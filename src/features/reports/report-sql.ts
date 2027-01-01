import { sql } from 'drizzle-orm'

import {
  DEFAULT_REPORT_LIMIT,
  cleanTotals,
  cleanValue,
  isNumberKind,
  measureColumns,
  queryConditions,
  resolveSort,
} from '#/features/reports/report-engine.ts'
import {
  CHARGES_LABEL,
  NO_CATEGORY_LABEL,
  NO_SALESPERSON_LABEL,
} from '#/features/reports/report-sources.ts'
import { KIND_LABELS, reportSpec } from '#/features/reports/report-specs.ts'

import type { SQL } from 'drizzle-orm'
import type { AppDatabase } from '#/db/client.ts'
import type {
  ReportQuery,
  ReportRepository,
  ReportRow,
} from '#/features/reports/report-engine.ts'
import type {
  ReportCondition,
  ReportMeasure,
  ReportSource,
  ReportSpec,
} from '#/features/reports/report-specs.ts'

/**
 * The same sources as `report-sources.ts`, in SQL. Amounts are stored as
 * text, so each is cast where it is read. Every subquery filters on the
 * company.
 */

const epochMs = (column: SQL) =>
  sql`round(extract(epoch from ${column}) * 1000)::numeric`

const moneyAccounts = (companyId: string) => sql`
  select id from ledger_accounts
  where company_id = ${companyId}
    and (system_key in ('cash', 'bank') or account_group = 'bank')`

/** Pairs notes with the stock of their return; see `matchReturns`. */
const returnMatches = (companyId: string) => sql`
  select note_id, return_id, cost, party_id, document_id, note_number from (
    select n.id as note_id, r.return_id, r.cost, n.party_id,
      n.reference_document_id as document_id, n.note_number,
      row_number() over (partition by n.id
        order by abs(${epochMs(sql`n.created_at`)} - r.created_ms), r.return_id collate "C") as note_rank,
      row_number() over (partition by r.return_id
        order by abs(${epochMs(sql`n.created_at`)} - r.created_ms), n.id) as return_rank
    from credit_debit_notes n
    join (
      select reference_id as return_id, reference_type,
        min(occurred_on) as occurred_on,
        min(${epochMs(sql`created_at`)}) as created_ms,
        sum(coalesce(value, '0')::numeric) as cost
      from stock_movements
      where company_id = ${companyId}
        and reference_type in ('sales_return', 'purchase_return')
      group by reference_id, reference_type
    ) r on r.occurred_on = n.note_date
      and r.reference_type = case n.note_type when 'credit' then 'sales_return' else 'purchase_return' end
    where n.company_id = ${companyId}
  ) ranked
  where note_rank = 1 and return_rank = 1`

const modeLabel = (mode: SQL) =>
  sql`case ${mode} ${sql.join(
    (['cash', 'upi', 'card', 'bank', 'cheque'] as const).map(
      (id) => sql`when ${id} then ${KIND_LABELS[id]}::text`,
    ),
    sql` `,
  )} else '' end`

function documents(companyId: string) {
  const zero = sql`0::numeric`
  return sql`
  select i.id::text as id, i.id::text as "docId", 'sale' as kind,
    i.invoice_date as date, ${epochMs(sql`i.created_at`)} as "createdAt",
    i.invoice_number as number, i.customer_id::text as "partyId",
    p.name as "partyName", '' as category,
    coalesce(nullif(i.salesperson, ''), ${NO_SALESPERSON_LABEL}::text) as salesperson,
    i.ledger_entry_id as "entryId", null::uuid as "otherEntryId",
    case i.payment_mode when 'cash' then 'cash' else '' end as mode,
    case i.payment_mode when 'cash' then ${KIND_LABELS.cash}::text else coalesce((
      select string_agg(label, ' + ' order by first) from (
        select ${modeLabel(sql`pay.value ->> 'mode'`)} as label, min(pay.ordinality) as first
        from jsonb_array_elements(case jsonb_typeof(i.payments) when 'array' then i.payments else '[]'::jsonb end)
          with ordinality pay
        where coalesce(pay.value ->> 'cancelled', 'false') <> 'true'
        group by 1
      ) modes), '') end as "paidBy",
    i.total_amount::numeric - i.total_gst_amount::numeric - i.tcs_amount::numeric as net,
    i.total_gst_amount::numeric as gst, i.total_amount::numeric as total,
    i.total_amount::numeric as amount, i.outstanding_amount::numeric as balance,
    case i.payment_mode when 'cash' then i.total_amount::numeric else 0 end as "moneyIn",
    ${zero} as "moneyOut",
    i.bill_discount::numeric + coalesce((
      select sum(l.discount_amount::numeric) from sales_invoice_lines l
      where l.sales_invoice_id = i.id), 0) as discount,
    coalesce(c.cost, 0) as cost,
    i.total_amount::numeric - i.total_gst_amount::numeric - i.tcs_amount::numeric - coalesce(c.cost, 0) as profit
  from sales_invoices i
  join parties p on p.id = i.customer_id and p.company_id = ${companyId}
  left join (
    select reference_id, sum(coalesce(value, '0')::numeric) as cost
    from stock_movements
    where company_id = ${companyId} and reference_type = 'sales_invoice'
    group by reference_id
  ) c on c.reference_id = i.id::text
  where i.company_id = ${companyId} and i.status <> 'cancelled'
  union all
  select b.id::text, b.id::text, 'purchase', b.bill_date,
    ${epochMs(sql`b.created_at`)}, b.supplier_bill_number, b.supplier_id::text,
    p.name, '', '', b.ledger_entry_id, null::uuid, '', '',
    b.total_amount::numeric + b.tds_amount::numeric - case when b.reverse_charge then 0 else b.total_gst_amount::numeric end,
    case when b.reverse_charge then 0 else b.total_gst_amount::numeric end,
    b.total_amount::numeric + b.tds_amount::numeric, b.total_amount::numeric + b.tds_amount::numeric,
    b.outstanding_amount::numeric, 0, 0,
    b.bill_discount::numeric + coalesce((
      select sum(l.discount_amount::numeric) from purchase_bill_lines l
      where l.purchase_bill_id = b.id), 0),
    0, 0
  from purchase_bills b
  join parties p on p.id = b.supplier_id and p.company_id = ${companyId}
  where b.company_id = ${companyId} and b.status <> 'cancelled'
  union all
  select n.id::text, n.reference_document_id,
    case n.note_type when 'credit' then 'sale_return' else 'purchase_return' end,
    n.note_date, ${epochMs(sql`n.created_at`)}, n.note_number,
    n.party_id::text, p.name, '',
    case n.note_type when 'credit' then coalesce(nullif(s.salesperson, ''), ${NO_SALESPERSON_LABEL}::text) else '' end,
    n.ledger_entry_id, null::uuid, '', '',
    -n.taxable_amount::numeric, n.taxable_amount::numeric - n.total_amount::numeric,
    -n.total_amount::numeric, n.total_amount::numeric, 0, 0, 0, 0,
    case n.note_type when 'credit' then -coalesce(m.cost, 0) else 0 end,
    case n.note_type when 'credit' then coalesce(m.cost, 0) - n.taxable_amount::numeric else 0 end
  from credit_debit_notes n
  join parties p on p.id = n.party_id and p.company_id = ${companyId}
  left join (${returnMatches(companyId)}) m on m.note_id = n.id
  left join sales_invoices s on s.id::text = n.reference_document_id::text
    and s.company_id = ${companyId}
  where n.company_id = ${companyId}
  union all
  select v.id::text, v.id::text, v.kind, v.voucher_date,
    ${epochMs(sql`v.created_at`)}, v.voucher_number, v.party_id::text, p.name,
    '', '', v.ledger_entry_id, v.cheque_ledger_entry_id, v.mode, ${modeLabel(sql`v.mode`)}, 0, 0, 0,
    v.amount::numeric, 0,
    case v.kind when 'receipt' then v.amount::numeric else 0 end,
    case v.kind when 'receipt' then 0 else v.amount::numeric end, 0, 0, 0
  from payment_vouchers v
  join parties p on p.id = v.party_id and p.company_id = ${companyId}
  where v.company_id = ${companyId} and v.status <> 'cancelled'
  union all
  select e.id::text, e.id::text, 'expense', e.expense_date,
    ${epochMs(sql`e.created_at`)}, coalesce(nullif(e.expense_number, ''), e.bill_number),
    null, coalesce(nullif(e.narration, ''), e.supplier_name), a.name, '',
    e.ledger_entry_id, null::uuid, paid.mode, ${modeLabel(sql`paid.mode`)},
    coalesce(e.taxable_amount, e.amount)::numeric, e.gst_amount::numeric,
    e.amount::numeric, e.amount::numeric, 0, 0, e.amount::numeric, 0, 0, 0
  from expenses e
  join ledger_accounts a on a.id = e.expense_account_id and a.company_id = ${companyId}
  cross join lateral (
    select case when exists (
      select 1 from ledger_accounts c
      where c.id = e.payment_account_id and c.company_id = ${companyId} and c.system_key = 'cash'
    ) then 'cash' else 'bank' end as mode
  ) paid
  where e.company_id = ${companyId} and e.status <> 'cancelled'
  union all
  select t.id::text, t.id::text,
    case when t.kind like 'loan%' then 'loan' else t.kind end, t.entry_date,
    ${epochMs(sql`t.created_at`)}, t.entry_number, null,
    f.name || ' to ' || d.name, '', '', t.ledger_entry_id, null::uuid, '', '', 0, 0, 0,
    t.amount::numeric, 0,
    case when d.is_money and not f.is_money then t.amount::numeric else 0 end,
    case when f.is_money and not d.is_money then t.amount::numeric else 0 end,
    0, 0, 0
  from cash_bank_entries t
  join (
    select id, name, id in (${moneyAccounts(companyId)}) as is_money
    from ledger_accounts where company_id = ${companyId}
  ) f on f.id = t.from_account_id
  join (
    select id, name, id in (${moneyAccounts(companyId)}) as is_money
    from ledger_accounts where company_id = ${companyId}
  ) d on d.id = t.to_account_id
  where t.company_id = ${companyId} and t.status <> 'cancelled'`
}

/** Return lines with the note's value spread over them; see `returnLines`. */
function returnedLines(companyId: string) {
  return sql`
  select note_id, line_id, item_id, gst_rate, quantity,
    case when last_line then taxable - coalesce(sum(taxable_part) over before, 0) else taxable_part end as taxable,
    case when last_line then gst - coalesce(sum(gst_part) over before, 0) else gst_part end as gst
  from (
    select *,
      round(taxable * weight / sum(weight) over (partition by note_id), 2) as taxable_part,
      round(gst * weight / sum(weight) over (partition by note_id), 2) as gst_part,
      row_number() over (partition by note_id order by line_id desc) = 1 as last_line
    from (
      select note_id, taxable, gst, line_id, item_id, gst_rate,
        case when max(stock_weight) over (partition by note_id) > 0 then stock_weight else line_taxable end as weight,
        case when max(stock_weight) over (partition by note_id) > 0 then line_quantity * back / nullif(billed, 0) else 0 end as quantity
      from (
        select n.id as note_id, n.taxable_amount::numeric as taxable,
          n.total_gst_amount::numeric as gst, l.id as line_id, l.item_id, l.gst_rate,
          l.taxable_amount::numeric as line_taxable,
          l.quantity::numeric * l.unit_factor::numeric as line_quantity,
          sum(l.quantity::numeric * l.unit_factor::numeric) over (partition by n.id, l.item_id) as billed,
          coalesce(r.quantity, 0) as back,
          coalesce(l.taxable_amount::numeric * r.quantity
            / nullif(sum(l.quantity::numeric * l.unit_factor::numeric) over (partition by n.id, l.item_id), 0), 0) as stock_weight
        from credit_debit_notes n
        join (
          select id, sales_invoice_id::text as document_id, item_id, gst_rate, quantity, unit_factor, taxable_amount
          from sales_invoice_lines
          where sales_invoice_id in (select id from sales_invoices where company_id = ${companyId})
          union all
          select id, purchase_bill_id::text, item_id, gst_rate, quantity, unit_factor, taxable_amount
          from purchase_bill_lines
          where purchase_bill_id in (select id from purchase_bills where company_id = ${companyId})
        ) l on l.document_id = n.reference_document_id
        left join (${returnMatches(companyId)}) m on m.note_id = n.id
        left join (
          select reference_id, item_id, sum(quantity::numeric) as quantity
          from stock_movements
          where company_id = ${companyId} and reference_type in ('sales_return', 'purchase_return')
          group by reference_id, item_id
        ) r on r.reference_id = m.return_id and r.item_id = l.item_id
        where n.company_id = ${companyId}
      ) billed_lines
    ) weighted
    where weight > 0
  ) split
  window before as (partition by note_id order by line_id rows between unbounded preceding and 1 preceding)`
}

function lines(companyId: string) {
  return sql`
  select f.id, f.part, f.kind, f.date, f.party_id::text as "partyId",
    coalesce(p.name, '') as "partyName", coalesce(it.id::text, 'charges') as "itemId",
    coalesce(it.name, ${CHARGES_LABEL}::text) as "itemName",
    case when it.id is null then ${CHARGES_LABEL}::text
      else coalesce(nullif(it.item_group, ''), ${NO_CATEGORY_LABEL}::text) end as category,
    coalesce(it.hsn_code, '') as hsn, coalesce(it.base_unit, '') as unit,
    round(f.gst_rate, 2)::text as "gstRate", f.quantity,
    case when f.kind = 'sale_return' then -f.quantity else 0 end as returned,
    f.net, f.gst, f.net + f.gst as total, f.cost, f.net - f.cost as profit
  from (
    select l.id::text as id, 'line' as part, 'sale' as kind, i.invoice_date as date,
      i.customer_id as party_id, l.item_id, l.gst_rate::numeric as gst_rate,
      l.quantity::numeric * l.unit_factor::numeric as quantity,
      l.taxable_amount::numeric as net,
      l.gst_amount::numeric as gst, 0::numeric as cost
    from sales_invoice_lines l
    join sales_invoices i on i.id = l.sales_invoice_id
    where i.company_id = ${companyId} and i.status <> 'cancelled'
    union all
    select l.id::text, 'line', 'purchase', b.bill_date, b.supplier_id, l.item_id,
      l.gst_rate::numeric, l.quantity::numeric * l.unit_factor::numeric,
      l.taxable_amount::numeric,
      l.gst_amount::numeric, 0
    from purchase_bill_lines l
    join purchase_bills b on b.id = l.purchase_bill_id
    where b.company_id = ${companyId} and b.status <> 'cancelled'
    union all
    select i.id::text, 'charge', 'sale', i.invoice_date, i.customer_id, null::uuid,
      0, 0, i.total_amount::numeric - i.total_gst_amount::numeric - i.tcs_amount::numeric - t.taxable, 0, 0
    from sales_invoices i
    cross join lateral (
      select coalesce(sum(taxable_amount::numeric), 0) as taxable
      from sales_invoice_lines where sales_invoice_id = i.id
    ) t
    where i.company_id = ${companyId} and i.status <> 'cancelled'
      and i.total_amount::numeric - i.total_gst_amount::numeric - i.tcs_amount::numeric <> t.taxable
    union all
    select r.note_id::text || ':' || r.line_id::text, 'line',
      case n.note_type when 'credit' then 'sale_return' else 'purchase_return' end,
      n.note_date, n.party_id, r.item_id, r.gst_rate::numeric, -r.quantity,
      -r.taxable, -r.gst, 0
    from (${returnedLines(companyId)}) r
    join credit_debit_notes n on n.id = r.note_id
    union all
    select s.id::text, 'cost', 'sale', s.occurred_on, i.customer_id, s.item_id,
      0, 0, 0, 0, coalesce(s.value, '0')::numeric
    from stock_movements s
    join sales_invoices i on i.id::text = s.reference_id
    where s.company_id = ${companyId} and s.reference_type = 'sales_invoice'
      and i.company_id = ${companyId} and i.status <> 'cancelled'
    union all
    select s.id::text, 'cost', 'sale_return', s.occurred_on, m.party_id, s.item_id,
      0, 0, 0, 0, -coalesce(s.value, '0')::numeric
    from stock_movements s
    left join (${returnMatches(companyId)}) m on m.return_id = s.reference_id
    where s.company_id = ${companyId} and s.reference_type = 'sales_return'
    union all
    select e.id::text, 'expense', 'expense', e.expense_date, null, null,
      e.gst_rate::numeric, 0, coalesce(e.taxable_amount, e.amount)::numeric,
      e.gst_amount::numeric, 0
    from expenses e
    where e.company_id = ${companyId} and e.status <> 'cancelled' and e.itc_claimed
  ) f
  left join parties p on p.id = f.party_id and p.company_id = ${companyId}
  left join items it on it.id = f.item_id and it.company_id = ${companyId}`
}

function cash(companyId: string, accountId?: string) {
  return sql`
  select e.id::text as id, d."docId", coalesce(d.kind, 'journal') as kind,
    e.entry_date as date, ${epochMs(sql`e.created_at`)} as "createdAt",
    coalesce(d.number, '') as number,
    coalesce(nullif(d."partyName", ''), e.narration) as "partyName",
    m.net, greatest(m.net, 0) as "moneyIn", greatest(-m.net, 0) as "moneyOut"
  from (
    select entry_id, sum(debit::numeric - credit::numeric) as net
    from ledger_lines
    where company_id = ${companyId}
      and ledger_account_id in (${moneyAccounts(companyId)})
      ${accountId ? sql`and ledger_account_id = ${accountId}` : sql``}
    group by entry_id
  ) m
  join ledger_entries e on e.id = m.entry_id
  left join (
    select * from (
      select "docId", kind, number, "partyName", unnest(array["entryId", "otherEntryId"]) as entry_id
      from (${documents(companyId)}) docs
    ) by_entry where entry_id is not null
  ) d on d.entry_id = e.id
  where e.company_id = ${companyId} and m.net <> 0
    and not exists (
      select 1 from sales_invoices i
      where i.company_id = ${companyId} and i.status = 'cancelled'
        and (i.ledger_entry_id = e.id or (
          e.voucher_type = 'sales' and e.entry_date = i.invoice_date
          and e.narration = 'Cancellation of sales invoice ' || i.invoice_number)))
    and not exists (
      select 1 from (
        select ledger_entry_id, cancel_ledger_entry_id from payment_vouchers
        where company_id = ${companyId} and status = 'cancelled'
        union all
        select ledger_entry_id, cancel_ledger_entry_id from expenses
        where company_id = ${companyId} and status = 'cancelled'
        union all
        select ledger_entry_id, cancel_ledger_entry_id from cash_bank_entries
        where company_id = ${companyId} and status = 'cancelled'
      ) x where e.id in (x.ledger_entry_id, x.cancel_ledger_entry_id))`
}

/** Blank or unreadable reorder levels mean no minimum. */
const reorderLevel = sql`case when trim(i.reorder_level) ~ '^-?[0-9]+(\\.[0-9]+)?$' then trim(i.reorder_level)::numeric else 0 end`

function stock(companyId: string) {
  return sql`
  select id, "itemName", category, unit, quantity, value, "saleRate",
    case when quantity > 0 then round(value / quantity, 2) else 0 end as "averageCost",
    "reorderLevel", greatest("reorderLevel" - quantity, 0) as "shortBy",
    case when quantity <= 0 or ("reorderLevel" > 0 and quantity <= "reorderLevel") then 'yes' else 'no' end as low
  from (
    select i.id::text as id, i.name as "itemName",
      coalesce(nullif(i.item_group, ''), ${NO_CATEGORY_LABEL}::text) as category,
      i.base_unit as unit, coalesce(b.quantity, '0')::numeric as quantity,
      coalesce(b.value, '0')::numeric as value, i.sale_rate::numeric as "saleRate",
      ${reorderLevel} as "reorderLevel"
    from items i
    left join stock_balances b on b.item_id = i.id and b.company_id = ${companyId}
    where i.company_id = ${companyId} and i.tracks_inventory
  ) tracked`
}

function movements(companyId: string, itemId?: string) {
  return sql`
  select s.id::text as id, coalesce(m.document_id, d.id) as "docId",
    case s.reference_type
      when 'sales_invoice' then 'sale'
      when 'sales_return' then 'sale_return'
      when 'purchase_bill' then 'purchase'
      when 'purchase_return' then 'purchase_return'
      when 'grn' then 'goods_received'
      else case
        when s.movement_type = 'opening' then 'opening'
        when s.movement_type like 'transfer%' then 'stock_transfer'
        else 'stock_adjustment' end
    end as kind,
    s.occurred_on as date, ${epochMs(sql`s.created_at`)} as "createdAt",
    case when s.reference_type = 'manufacture' then s.reference_id
      else coalesce(m.note_number, d.number, '') end as number,
    coalesce(m.party_id, d.party_id)::text as "partyId",
    coalesce(p.name, '') as "partyName",
    case s.direction when 'in' then s.quantity::numeric else 0 end as "quantityIn",
    case s.direction when 'in' then 0 else s.quantity::numeric end as "quantityOut",
    sum(case s.direction when 'in' then s.quantity::numeric else -s.quantity::numeric end)
      over (order by s.occurred_on, ${epochMs(sql`s.created_at`)}, s.id) as closing,
    coalesce(s.value, '0')::numeric as value
  from stock_movements s
  left join (
    select id::text as id, invoice_number as number, customer_id as party_id, status, 'sales_invoice' as type
    from sales_invoices where company_id = ${companyId}
    union all
    select id::text, supplier_bill_number, supplier_id, status, 'purchase_bill'
    from purchase_bills where company_id = ${companyId}
  ) d on d.id = s.reference_id and d.type = s.reference_type
  left join (${returnMatches(companyId)}) m on m.return_id = s.reference_id
  left join parties p on p.id = coalesce(m.party_id, d.party_id) and p.company_id = ${companyId}
  where s.company_id = ${companyId}
    and s.item_id = ${itemId ?? null}::uuid
    and s.reference_type not like '%\\_cancel'
    and not (s.reference_type = 'manufacture' and exists (
      select 1 from stock_movements c
      where c.company_id = ${companyId} and c.reference_type = 'manufacture_cancel'
        and c.reference_id = s.reference_id))
    and (s.reference_type not in ('sales_invoice', 'purchase_bill') or d.status <> 'cancelled')`
}

function balances(companyId: string) {
  const settled = (alias: SQL) => sql`greatest(0,
    ${alias}.total_amount::numeric - ${alias}.outstanding_amount::numeric
    - coalesce((
      select sum(a.amount::numeric) from payment_allocations a
      join payment_vouchers v on v.id = a.voucher_id
      where a.company_id = ${companyId} and a.document_id = ${alias}.id and v.status <> 'cancelled'), 0)
    - coalesce((
      select sum(n.total_amount::numeric) from credit_debit_notes n
      where n.company_id = ${companyId} and n.reference_document_id = ${alias}.id::text), 0))`
  return sql`
  select p.id::text as id, p.id::text as "partyId", p.name as "partyName",
    p.contact_phone as phone,
    case when coalesce(t.net, 0) = 0 then 'settled' when t.net > 0 then 'get' else 'give' end as kind,
    greatest(coalesce(t.net, 0), 0) as receivable,
    greatest(-coalesce(t.net, 0), 0) as payable,
    nullif(p.credit_limit, '')::numeric as "creditLimit"
  from parties p
  left join (
    select party_id, sum(net) as net from (
      select i.customer_id as party_id, i.total_amount::numeric - ${settled(sql`i`)} as net
      from sales_invoices i
      where i.company_id = ${companyId} and i.status <> 'cancelled' and i.payment_mode <> 'cash'
      union all
      select b.supplier_id, ${settled(sql`b`)} - b.total_amount::numeric
      from purchase_bills b
      where b.company_id = ${companyId} and b.status <> 'cancelled'
      union all
      select party_id, case note_type when 'credit' then -total_amount::numeric else total_amount::numeric end
      from credit_debit_notes where company_id = ${companyId}
      union all
      select party_id, case kind when 'receipt' then -amount::numeric else amount::numeric end
      from payment_vouchers where company_id = ${companyId} and status <> 'cancelled'
      union all
      select party_id, case side when 'receivable' then amount::numeric else -amount::numeric end
      from party_opening_balances where company_id = ${companyId}
    ) parts group by party_id
  ) t on t.party_id = p.id
  where p.company_id = ${companyId}`
}

function orders(companyId: string) {
  return sql`
  select o.id::text as id, o.id::text as "docId", o.kind, o.date,
    ${epochMs(sql`o.created_at`)} as "createdAt", o.number,
    o.party_id::text as "partyId", p.name as "partyName", o.items, o.amount
  from (
    select d.id, 'sales_order' as kind, d.document_date as date, d.created_at,
      d.document_number as number, d.customer_id as party_id,
      (select count(*) from sales_document_lines l where l.sales_document_id = d.id) as items,
      d.total_amount::numeric as amount
    from sales_documents d
    where d.company_id = ${companyId} and d.document_type = 'sales_order' and d.status = 'open'
    union all
    select r.id, 'purchase_order', r.order_date, r.created_at, r.order_number, r.supplier_id,
      (select count(*) from purchase_order_lines l where l.purchase_order_id = r.id),
      r.total_amount::numeric
    from purchase_orders r
    where r.company_id = ${companyId} and r.status = 'open'
  ) o
  join parties p on p.id = o.party_id and p.company_id = ${companyId}`
}

function sourceSql(source: ReportSource, query: ReportQuery): SQL {
  const { companyId } = query
  switch (source) {
    case 'documents':
      return documents(companyId)
    case 'lines':
      return lines(companyId)
    case 'cash':
      return cash(companyId, query.accountId)
    case 'stock':
      return stock(companyId)
    case 'movements':
      return movements(companyId, query.itemId)
    case 'balances':
      return balances(companyId)
    case 'orders':
      return orders(companyId)
  }
}

const name = (id: string) => sql.identifier(id)

function conditionSql({ field, in: values }: ReportCondition) {
  return sql`${name(field)} in (${sql.join(
    values.map((value) => sql`${value}`),
    sql`, `,
  )})`
}

function where(conditions: Array<SQL>) {
  return conditions.length > 0
    ? sql`where ${sql.join(conditions, sql` and `)}`
    : sql``
}

function measureSql(measure: ReportMeasure) {
  if ('pick' in measure) return sql`max(${name(measure.pick)})`
  const when = measure.when
    ? sql` filter (where ${conditionSql(measure.when)})`
    : sql``
  return 'count' in measure
    ? sql`count(*)${when}`
    : sql`coalesce(sum(${name(measure.sum)})${when}, 0)`
}

/** Report rows before search, sort and paging. */
function rowsSql(spec: ReportSpec, query: ReportQuery) {
  const conditions = queryConditions(spec, query).map(conditionSql)
  if (spec.period !== null) {
    if (query.from) conditions.push(sql`date >= ${query.from}`)
    if (query.to) conditions.push(sql`date <= ${query.to}`)
  }
  const source = sql`(${sourceSql(spec.source, query)}) source`
  const rows = spec.group
    ? sql`select ${name(spec.group.by)} as id, ${sql.join(
        Object.entries(spec.group.measures).map(
          ([id, measure]) => sql`${measureSql(measure)} as ${name(id)}`,
        ),
        sql`, `,
      )} from ${source} ${where(conditions)} group by ${name(spec.group.by)}`
    : sql`select * from ${source} ${where(conditions)}`

  const percents = Object.entries(spec.percent ?? {}).map(
    ([id, [part, whole]]) =>
      sql`round(round(${name(part)}, 2) / nullif(round(${name(whole)}, 2), 0) * 100, 2) as ${name(id)}`,
  )
  const nonZero = spec.nonZero
    ? sql`where ${sql.join(
        spec.nonZero.map((id) => sql`${name(id)} <> 0`),
        sql` or `,
      )}`
    : sql``
  return sql`select *${percents.length > 0 ? sql`, ${sql.join(percents, sql`, `)}` : sql``} from (${rows}) grouped ${nonZero}`
}

function searchSql(spec: ReportSpec, search: string | undefined) {
  const term = search?.trim().toLowerCase()
  if (!term) return sql``
  if (spec.search.length === 0) return sql``
  return sql`where ${sql.join(
    spec.search.map(
      (id) => sql`strpos(lower(coalesce(${name(id)}, '')), ${term}) > 0`,
    ),
    sql` or `,
  )}`
}

function orderSql(spec: ReportSpec, query: ReportQuery) {
  const { column, dir } = resolveSort(spec, query)
  const way = dir === 'asc' ? sql`asc` : sql`desc`
  const field = name(column.id)
  const keys = isNumberKind(column.kind)
    ? [sql`${field}::numeric ${way} nulls last`]
    : [
        sql`(coalesce(${field}, '') = '')`,
        ...(column.natural ? [sql`length(${field}) ${way}`] : []),
        sql`lower(${field}) collate "C" ${way}`,
      ]
  if (!spec.group && spec.source !== 'stock' && spec.source !== 'balances') {
    keys.push(sql`"createdAt" ${way}`)
  }
  keys.push(sql`id collate "C" ${way}`)
  return sql.join(keys, sql`, `)
}

function rowsOf(result: unknown): Array<Record<string, unknown>> {
  return Array.isArray(result)
    ? result
    : (result as { rows: Array<Record<string, unknown>> }).rows
}

function toReportRow(
  spec: ReportSpec,
  record: Record<string, unknown>,
): ReportRow {
  const row: ReportRow = {}
  for (const [id, value] of Object.entries(record)) {
    row[id] = value === null || value === undefined ? null : String(value)
  }
  for (const column of spec.columns) {
    row[column.id] = cleanValue(column.kind, record[column.id])
  }
  return row
}

/** Adds up and pages in Postgres; every source is scoped to the company. */
export class DrizzleReportRepository implements ReportRepository {
  constructor(private readonly database: AppDatabase) {}

  async run(query: ReportQuery) {
    const spec = reportSpec(query.report)
    const matching = sql`(select * from (${rowsSql(spec, query)}) report ${searchSql(spec, query.search)}) matching`
    const sums = measureColumns(spec).map(
      (id) => sql`, coalesce(sum(${name(id)}), 0) as ${name(id)}`,
    )
    const { opening } = spec
    const [page, totals, before] = await Promise.all([
      this.database.execute(
        sql`select * from ${matching} order by ${orderSql(spec, query)} limit ${query.limit ?? DEFAULT_REPORT_LIMIT} offset ${query.offset ?? 0}`,
      ),
      this.database.execute(
        sql`select count(*) as "rowCount"${sql.join(sums, sql``)} from ${matching}`,
      ),
      opening && query.from
        ? this.database.execute(
            sql`select coalesce(sum(${name(opening)}), 0) as opening from (${sourceSql(spec.source, query)}) source ${where(
              [
                ...queryConditions(spec, query).map(conditionSql),
                sql`date < ${query.from}`,
              ],
            )}`,
          )
        : null,
    ])
    const sumRow = rowsOf(totals)[0]
    return {
      rows: rowsOf(page).map((record) => toReportRow(spec, record)),
      totals: cleanTotals(
        spec,
        Object.fromEntries(
          Object.entries(sumRow).map(([id, value]) => [id, String(value)]),
        ),
      ),
      rowCount: Number(sumRow.rowCount),
      opening: opening
        ? cleanValue('money', before ? rowsOf(before)[0].opening : '0')
        : null,
    }
  }
}
