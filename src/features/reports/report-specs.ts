import type { PeriodPreset } from '#/lib/list-period.ts'

/**
 * Every table report is a description: which source rows it reads, how they
 * are grouped, and which columns it shows. One engine runs the descriptions in
 * SQL and one in memory (tests, no-DB dev), so a report is defined once.
 */

/**
 * - `documents`: one row per bill, return, receipt, payment, expense, transfer
 * - `lines`: one row per item line, with returns as negative lines
 * - `cash`: one row per entry that moved money in cash or bank accounts
 * - `stock`: one row per stock item as it stands now
 * - `movements`: one row per stock movement of the chosen item
 * - `balances`: one row per party as it stands now
 * - `orders`: open sale and purchase orders
 */
export type ReportSource =
  'documents' | 'lines' | 'cash' | 'stock' | 'movements' | 'balances' | 'orders'

export type CellKind =
  'text' | 'date' | 'kind' | 'money' | 'quantity' | 'count' | 'percent'

export type ReportCondition = { field: string; in: Array<string> }

export type ReportMeasure =
  | { sum: string; when?: ReportCondition }
  | { count: true; when?: ReportCondition }
  /** The same on every row of the group, such as the party name. */
  | { pick: string }

export type ReportColumn = {
  id: string
  label: string
  kind: CellKind
  /** Adds the column up below the table. */
  total?: boolean
  /** Numbers like INV-9 and INV-10 sort in counting order. */
  natural?: boolean
  hideBelow?: 'lg' | 'xl'
  tone?: 'money-in' | 'money-out' | 'signed'
}

export type ReportFilter = 'party' | 'item' | 'category' | 'kind' | 'account'

export type ReportSpec = {
  source: ReportSource
  where?: Array<ReportCondition>
  group?: { by: string; measures: Record<string, ReportMeasure> }
  /** Column id to [part, whole]; blank when the whole is zero. */
  percent?: Record<string, [string, string]>
  /** Leaves out rows where all of these are zero. */
  nonZero?: Array<string>
  /** Money before the period, shown as opening and closing balance. */
  opening?: string
  columns: Array<ReportColumn>
  /** The period it opens with; null when it shows how things stand now. */
  period: PeriodPreset | null
  filters?: Array<ReportFilter>
  kinds?: Array<string>
  search: Array<string>
  sort: { by: string; dir: 'asc' | 'desc' }
  /** Must be chosen before the report has anything to show. */
  requires?: 'item'
}

export const NUMBER_KINDS: ReadonlyArray<CellKind> = [
  'money',
  'quantity',
  'count',
  'percent',
]

export const KIND_LABELS: Record<string, string> = {
  sale: 'Sale',
  sale_return: 'Sale return',
  purchase: 'Purchase',
  purchase_return: 'Purchase return',
  receipt: 'Payment received',
  payment: 'Payment made',
  expense: 'Expense',
  other_income: 'Other income',
  transfer: 'Transfer',
  adjustment: 'Balance adjustment',
  loan: 'Loan',
  journal: 'Journal',
  opening: 'Opening stock',
  goods_received: 'Goods received',
  stock_adjustment: 'Stock adjustment',
  stock_transfer: 'Godown transfer',
  sales_order: 'Sale order',
  purchase_order: 'Purchase order',
  get: "You'll get",
  give: "You'll give",
  settled: 'Settled',
  cash: 'Cash',
  upi: 'UPI',
  card: 'Card',
  bank: 'Bank transfer',
  cheque: 'Cheque',
}

const SALES: ReportCondition = { field: 'kind', in: ['sale', 'sale_return'] }
const PURCHASES: ReportCondition = {
  field: 'kind',
  in: ['purchase', 'purchase_return'],
}
const TRADE: ReportCondition = {
  field: 'kind',
  in: [...SALES.in, ...PURCHASES.in],
}
/** Item lines only: no bill charges and no separate cost rows. */
const ITEM_LINES: ReportCondition = { field: 'part', in: ['line'] }

const date: ReportColumn = { id: 'date', label: 'Date', kind: 'date' }
const number: ReportColumn = {
  id: 'number',
  label: 'No.',
  kind: 'text',
  natural: true,
}
const kind: ReportColumn = { id: 'kind', label: 'Type', kind: 'kind' }
const paidBy: ReportColumn = {
  id: 'paidBy',
  label: 'Paid by',
  kind: 'text',
  hideBelow: 'xl',
}
const party: ReportColumn = { id: 'partyName', label: 'Party', kind: 'text' }
const item: ReportColumn = { id: 'itemName', label: 'Item', kind: 'text' }
const category: ReportColumn = {
  id: 'category',
  label: 'Category',
  kind: 'text',
}
const money = (
  id: string,
  label: string,
  extra: Partial<ReportColumn> = {},
): ReportColumn => ({ id, label, kind: 'money', total: true, ...extra })
const quantity = (
  id: string,
  label: string,
  extra: Partial<ReportColumn> = {},
): ReportColumn => ({ id, label, kind: 'quantity', ...extra })

const NEWEST = { by: 'date', dir: 'desc' } as const
const profitColumns: Array<ReportColumn> = [
  money('net', 'Sale before GST'),
  money('cost', 'Cost'),
  money('profit', 'Profit', { tone: 'signed' }),
  { id: 'margin', label: 'Margin', kind: 'percent', hideBelow: 'lg' },
]
const profitMeasures: Record<string, ReportMeasure> = {
  net: { sum: 'net' },
  cost: { sum: 'cost' },
  profit: { sum: 'profit' },
}
const saleAndPurchase: Record<string, ReportMeasure> = {
  saleQuantity: { sum: 'quantity', when: SALES },
  saleAmount: { sum: 'net', when: SALES },
  purchaseQuantity: { sum: 'quantity', when: PURCHASES },
  purchaseAmount: { sum: 'net', when: PURCHASES },
}
const saleAndPurchaseColumns: Array<ReportColumn> = [
  quantity('saleQuantity', 'Sold'),
  money('saleAmount', 'Sale before GST'),
  quantity('purchaseQuantity', 'Bought'),
  money('purchaseAmount', 'Purchase before GST'),
]

const register = (trade: ReportCondition, noun: string): ReportSpec => ({
  source: 'documents',
  where: [trade],
  columns: [
    date,
    party,
    { ...number, label: 'Bill no.' },
    { ...kind, hideBelow: 'lg' },
    ...(noun === 'Sale' ? [paidBy] : []),
    money('net', 'Before GST', { hideBelow: 'lg' }),
    money('gst', 'GST', { hideBelow: 'lg' }),
    money('total', `${noun} total`),
    money('balance', 'Balance due'),
  ],
  period: 'this_month',
  filters: ['party', 'kind'],
  kinds: trade.in,
  search: ['number', 'partyName'],
  sort: NEWEST,
})

export const REPORT_SPECS = {
  'sale-register': register(SALES, 'Sale'),
  'purchase-register': register(PURCHASES, 'Purchase'),
  'day-book': {
    source: 'documents',
    columns: [
      date,
      { ...party, label: 'Party or details' },
      kind,
      number,
      paidBy,
      money('amount', 'Amount', { total: false }),
      money('moneyIn', 'Money in', { tone: 'money-in' }),
      money('moneyOut', 'Money out', { tone: 'money-out' }),
    ],
    period: 'today',
    filters: ['party', 'kind'],
    kinds: [...TRADE.in, 'receipt', 'payment', 'expense', 'other_income'],
    search: ['number', 'partyName'],
    sort: NEWEST,
  },
  'all-transactions': {
    source: 'documents',
    columns: [
      date,
      { ...party, label: 'Party or details' },
      kind,
      number,
      paidBy,
      money('amount', 'Amount', { total: false }),
      money('balance', 'Balance due', { total: false }),
    ],
    period: 'this_month',
    filters: ['party', 'kind'],
    kinds: [
      ...TRADE.in,
      'receipt',
      'payment',
      'expense',
      'other_income',
      'transfer',
      'adjustment',
      'loan',
    ],
    search: ['number', 'partyName'],
    sort: NEWEST,
  },
  'bill-profit': {
    source: 'documents',
    where: [SALES],
    percent: { margin: ['profit', 'net'] },
    columns: [
      date,
      party,
      { ...number, label: 'Bill no.' },
      { ...kind, hideBelow: 'xl' },
      ...profitColumns,
    ],
    period: 'this_month',
    filters: ['party'],
    search: ['number', 'partyName'],
    sort: NEWEST,
  },
  'party-profit': {
    source: 'documents',
    where: [SALES],
    group: {
      by: 'partyId',
      measures: {
        partyName: { pick: 'partyName' },
        bills: { count: true, when: { field: 'kind', in: ['sale'] } },
        ...profitMeasures,
      },
    },
    percent: { margin: ['profit', 'net'] },
    columns: [
      party,
      { id: 'bills', label: 'Bills', kind: 'count', total: true },
      ...profitColumns,
    ],
    period: 'this_month',
    filters: ['party'],
    search: ['partyName'],
    sort: { by: 'profit', dir: 'desc' },
  },
  'item-profit': {
    source: 'lines',
    where: [SALES],
    group: {
      by: 'itemId',
      measures: {
        itemName: { pick: 'itemName' },
        unit: { pick: 'unit' },
        sold: { sum: 'quantity', when: { field: 'kind', in: ['sale'] } },
        returned: { sum: 'returned' },
        gst: { sum: 'gst' },
        ...profitMeasures,
      },
    },
    percent: { margin: ['profit', 'net'] },
    columns: [
      item,
      quantity('sold', 'Sold'),
      quantity('returned', 'Returned', { hideBelow: 'lg' }),
      { id: 'unit', label: 'Unit', kind: 'text', hideBelow: 'lg' },
      money('gst', 'GST', { hideBelow: 'xl' }),
      ...profitColumns,
    ],
    period: 'this_month',
    filters: ['party', 'category'],
    search: ['itemName'],
    sort: { by: 'profit', dir: 'desc' },
  },
  'category-profit': {
    source: 'lines',
    where: [SALES],
    group: {
      by: 'category',
      measures: { category: { pick: 'category' }, ...profitMeasures },
    },
    percent: { margin: ['profit', 'net'] },
    columns: [category, ...profitColumns],
    period: 'this_month',
    filters: ['party'],
    search: ['category'],
    sort: { by: 'profit', dir: 'desc' },
  },
  'sales-by-salesperson': {
    source: 'documents',
    where: [SALES],
    group: {
      by: 'salesperson',
      measures: {
        salesperson: { pick: 'salesperson' },
        bills: { count: true, when: { field: 'kind', in: ['sale'] } },
        net: { sum: 'net' },
        total: { sum: 'total' },
        balance: { sum: 'balance' },
      },
    },
    columns: [
      { id: 'salesperson', label: 'Salesperson', kind: 'text' },
      { id: 'bills', label: 'Bills', kind: 'count', total: true },
      money('net', 'Sale before GST', { hideBelow: 'lg' }),
      money('total', 'Sale total'),
      money('balance', 'Balance due'),
    ],
    period: 'this_month',
    filters: ['party'],
    search: ['salesperson'],
    sort: { by: 'total', dir: 'desc' },
  },
  'cash-flow': {
    source: 'cash',
    opening: 'net',
    columns: [
      date,
      { ...number, hideBelow: 'lg' },
      kind,
      { id: 'partyName', label: 'Details', kind: 'text' },
      money('moneyIn', 'Money in', { tone: 'money-in' }),
      money('moneyOut', 'Money out', { tone: 'money-out' }),
    ],
    period: 'this_month',
    filters: ['account'],
    search: ['number', 'partyName'],
    sort: NEWEST,
  },
  'payment-modes': {
    source: 'documents',
    where: [{ field: 'mode', in: ['cash', 'upi', 'card', 'bank', 'cheque'] }],
    group: {
      by: 'mode',
      measures: {
        mode: { pick: 'mode' },
        entries: { count: true },
        moneyIn: { sum: 'moneyIn' },
        moneyOut: { sum: 'moneyOut' },
      },
    },
    columns: [
      { id: 'mode', label: 'Paid by', kind: 'kind' },
      { id: 'entries', label: 'Entries', kind: 'count', total: true },
      money('moneyIn', 'Received', { tone: 'money-in' }),
      money('moneyOut', 'Paid', { tone: 'money-out' }),
    ],
    period: 'this_month',
    filters: ['party'],
    search: [],
    sort: { by: 'moneyIn', dir: 'desc' },
  },
  'party-balances': {
    source: 'balances',
    columns: [
      party,
      { id: 'phone', label: 'Phone', kind: 'text' },
      { ...kind, label: 'Status', hideBelow: 'lg' },
      money('receivable', "You'll get", { tone: 'money-in' }),
      money('payable', "You'll give", { tone: 'money-out' }),
      money('creditLimit', 'Credit limit', { total: false, hideBelow: 'xl' }),
    ],
    period: null,
    filters: ['kind'],
    kinds: ['get', 'give', 'settled'],
    search: ['partyName', 'phone'],
    sort: { by: 'partyName', dir: 'asc' },
  },
  'party-by-item': {
    source: 'lines',
    where: [TRADE, ITEM_LINES],
    group: {
      by: 'partyId',
      measures: { partyName: { pick: 'partyName' }, ...saleAndPurchase },
    },
    columns: [party, ...saleAndPurchaseColumns],
    period: 'this_month',
    filters: ['item', 'category'],
    search: ['partyName'],
    sort: { by: 'saleAmount', dir: 'desc' },
  },
  'item-by-party': {
    source: 'lines',
    where: [TRADE, ITEM_LINES],
    group: {
      by: 'itemId',
      measures: { itemName: { pick: 'itemName' }, ...saleAndPurchase },
    },
    columns: [item, ...saleAndPurchaseColumns],
    period: 'this_month',
    filters: ['party', 'category'],
    search: ['itemName'],
    sort: { by: 'saleAmount', dir: 'desc' },
  },
  'party-sale-purchase': {
    source: 'documents',
    where: [TRADE],
    group: {
      by: 'partyId',
      measures: {
        partyName: { pick: 'partyName' },
        saleTotal: { sum: 'total', when: SALES },
        purchaseTotal: { sum: 'total', when: PURCHASES },
        balance: { sum: 'balance', when: SALES },
      },
    },
    columns: [
      party,
      money('saleTotal', 'Sale'),
      money('purchaseTotal', 'Purchase'),
      money('balance', 'Balance on sales', { hideBelow: 'lg' }),
    ],
    period: 'this_month',
    filters: [],
    search: ['partyName'],
    sort: { by: 'saleTotal', dir: 'desc' },
  },
  'category-sale-purchase': {
    source: 'lines',
    where: [TRADE, ITEM_LINES],
    group: {
      by: 'category',
      measures: { category: { pick: 'category' }, ...saleAndPurchase },
    },
    columns: [category, ...saleAndPurchaseColumns],
    period: 'this_month',
    filters: ['party'],
    search: ['category'],
    sort: { by: 'saleAmount', dir: 'desc' },
  },
  'stock-summary': {
    source: 'stock',
    columns: [
      item,
      { ...category, hideBelow: 'lg' },
      quantity('quantity', 'In stock'),
      { id: 'unit', label: 'Unit', kind: 'text', hideBelow: 'lg' },
      money('saleRate', 'Sale price', { total: false, hideBelow: 'xl' }),
      money('averageCost', 'Average cost', { total: false }),
      money('value', 'Stock value'),
    ],
    period: null,
    filters: ['category'],
    search: ['itemName', 'category'],
    sort: { by: 'itemName', dir: 'asc' },
  },
  'low-stock': {
    source: 'stock',
    where: [{ field: 'low', in: ['yes'] }],
    columns: [
      item,
      { ...category, hideBelow: 'lg' },
      quantity('quantity', 'In stock'),
      quantity('reorderLevel', 'Minimum'),
      quantity('shortBy', 'Short by'),
      { id: 'unit', label: 'Unit', kind: 'text', hideBelow: 'lg' },
      money('value', 'Stock value', { hideBelow: 'lg' }),
    ],
    period: null,
    filters: ['category'],
    search: ['itemName', 'category'],
    sort: { by: 'shortBy', dir: 'desc' },
  },
  'stock-by-category': {
    source: 'stock',
    group: {
      by: 'category',
      measures: {
        category: { pick: 'category' },
        items: { count: true },
        quantity: { sum: 'quantity' },
        value: { sum: 'value' },
      },
    },
    columns: [
      category,
      { id: 'items', label: 'Items', kind: 'count', total: true },
      quantity('quantity', 'In stock'),
      money('value', 'Stock value'),
    ],
    period: null,
    filters: [],
    search: ['category'],
    sort: { by: 'value', dir: 'desc' },
  },
  'item-detail': {
    source: 'movements',
    columns: [
      date,
      kind,
      { ...number, hideBelow: 'lg' },
      party,
      quantity('quantityIn', 'In', { total: true }),
      quantity('quantityOut', 'Out', { total: true }),
      quantity('closing', 'Balance'),
      money('value', 'Cost value', { total: false, hideBelow: 'xl' }),
    ],
    period: 'this_month',
    filters: ['item'],
    search: ['number', 'partyName'],
    sort: NEWEST,
    requires: 'item',
  },
  'discount-report': {
    source: 'documents',
    where: [TRADE],
    group: {
      by: 'partyId',
      measures: {
        partyName: { pick: 'partyName' },
        saleDiscount: { sum: 'discount', when: SALES },
        purchaseDiscount: { sum: 'discount', when: PURCHASES },
      },
    },
    nonZero: ['saleDiscount', 'purchaseDiscount'],
    columns: [
      party,
      money('saleDiscount', 'Discount given'),
      money('purchaseDiscount', 'Discount received'),
    ],
    period: 'this_month',
    filters: [],
    search: ['partyName'],
    sort: { by: 'saleDiscount', dir: 'desc' },
  },
  'gst-rate': {
    source: 'lines',
    where: [{ field: 'part', in: ['line', 'expense'] }],
    group: {
      by: 'gstRate',
      measures: {
        gstRate: { pick: 'gstRate' },
        saleTaxable: { sum: 'net', when: SALES },
        saleGst: { sum: 'gst', when: SALES },
        purchaseTaxable: {
          sum: 'net',
          when: { field: 'kind', in: [...PURCHASES.in, 'expense'] },
        },
        purchaseGst: {
          sum: 'gst',
          when: { field: 'kind', in: [...PURCHASES.in, 'expense'] },
        },
      },
    },
    columns: [
      { id: 'gstRate', label: 'GST rate', kind: 'percent' },
      money('saleTaxable', 'Taxable sale'),
      money('saleGst', 'GST on sale'),
      money('purchaseTaxable', 'Taxable purchase'),
      money('purchaseGst', 'GST on purchase'),
    ],
    period: 'this_month',
    filters: [],
    search: [],
    sort: { by: 'gstRate', dir: 'asc' },
  },
  'hsn-summary': {
    source: 'lines',
    where: [SALES, ITEM_LINES],
    group: {
      by: 'hsn',
      measures: {
        hsn: { pick: 'hsn' },
        quantity: { sum: 'quantity' },
        net: { sum: 'net' },
        gst: { sum: 'gst' },
        total: { sum: 'total' },
      },
    },
    columns: [
      { id: 'hsn', label: 'HSN / SAC', kind: 'text' },
      quantity('quantity', 'Quantity'),
      money('net', 'Taxable value'),
      money('gst', 'GST'),
      money('total', 'Total value'),
    ],
    period: 'this_month',
    filters: [],
    search: ['hsn'],
    sort: { by: 'hsn', dir: 'asc' },
  },
  'expense-by-category': {
    source: 'documents',
    where: [{ field: 'kind', in: ['expense'] }],
    group: {
      by: 'category',
      measures: {
        category: { pick: 'category' },
        entries: { count: true },
        amount: { sum: 'amount' },
      },
    },
    columns: [
      { ...category, label: 'Expense category' },
      { id: 'entries', label: 'Entries', kind: 'count', total: true },
      money('amount', 'Amount'),
    ],
    period: 'this_month',
    filters: [],
    search: ['category'],
    sort: { by: 'amount', dir: 'desc' },
  },
  'expense-register': {
    source: 'documents',
    where: [{ field: 'kind', in: ['expense'] }],
    columns: [
      date,
      number,
      { ...category, label: 'Expense category' },
      { id: 'partyName', label: 'Details', kind: 'text' },
      money('net', 'Before GST', { hideBelow: 'lg' }),
      money('gst', 'GST', { hideBelow: 'lg' }),
      money('amount', 'Amount'),
    ],
    period: 'this_month',
    filters: ['category'],
    search: ['number', 'partyName', 'category'],
    sort: NEWEST,
  },
  'orders-pending': {
    source: 'orders',
    columns: [
      date,
      number,
      kind,
      party,
      { id: 'items', label: 'Items', kind: 'count', total: true },
      money('amount', 'Order value'),
    ],
    period: 'all',
    filters: ['party', 'kind'],
    kinds: ['sales_order', 'purchase_order'],
    search: ['number', 'partyName'],
    sort: { by: 'date', dir: 'asc' },
  },
} satisfies Record<string, ReportSpec>

export type ReportId = keyof typeof REPORT_SPECS

export const REPORT_IDS = Object.keys(REPORT_SPECS) as [
  ReportId,
  ...Array<ReportId>,
]

export function reportSpec(id: ReportId): ReportSpec {
  return REPORT_SPECS[id]
}

export function isReportId(id: string): id is ReportId {
  return id in REPORT_SPECS
}
