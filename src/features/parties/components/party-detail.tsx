import * as React from 'react'
import { skipToken, useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import {
  ArrowDownLeftIcon,
  ArrowUpRightIcon,
  ChevronLeftIcon,
  FileTextIcon,
  MessageCircleIcon,
  PencilIcon,
  PlusIcon,
  ReceiptTextIcon,
} from 'lucide-react'

import { DataList } from '#/components/list-page/data-list.tsx'
import { DetailFact } from '#/components/list-page/master-detail.tsx'
import { RowMenu } from '#/components/list-page/row-menu.tsx'
import { Badge } from '#/components/ui/badge.tsx'
import { Button } from '#/components/ui/button.tsx'
import {
  paymentTermsOptions,
  stateLabel,
} from '#/features/app-shell/data/india-masters.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { paymentReminderLink } from '#/features/dashboard/payment-reminder.ts'
import { VoucherPreviewSheet } from '#/features/documents/components/voucher-preview-sheet.tsx'
import { PartyStatementSheet } from '#/features/parties/components/party-statement-sheet.tsx'
import { formatStatementKind } from '#/features/parties/party-statement-service.ts'
import { PaymentVoucherSheet } from '#/features/payments/components/payment-voucher-sheet.tsx'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { partyTypeBadgeIntent } from '#/lib/badge-intent.ts'
import { formatMediumDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { cn } from '#/lib/utils.ts'

import type { VoucherPreviewTarget } from '#/features/documents/components/voucher-preview-sheet.tsx'
import type { PartyRecord } from '#/features/parties/party-service.ts'
import type { PartyStatementRow } from '#/features/parties/party-statement-service.ts'
import type { PaymentVoucherKind } from '#/features/payments/payment-voucher-service.ts'

const partyTypeLabels = {
  customer: 'Customer',
  supplier: 'Supplier',
  both: 'Customer and supplier',
}

const PAGE_SIZE = 50

/** The party's words for a balance: above zero they owe us. */
export function balanceView(balance: string | undefined) {
  const amount = Number(balance ?? 0)
  return amount > 0
    ? { label: "You'll get", className: 'text-money-in' }
    : amount < 0
      ? { label: "You'll give", className: 'text-money-out' }
      : { label: 'Settled', className: 'text-muted-foreground' }
}

export function PartyDetail({
  party,
  balance,
  onBack,
  onEdit,
}: {
  party: PartyRecord
  /** Undefined while loading. */
  balance: string | undefined
  onBack: () => void
  onEdit: () => void
}) {
  const trpc = useTRPC()
  const navigate = useNavigate()
  const { companyId, company, capabilities, isReady } = useWorkspace()
  const [statementOpen, setStatementOpen] = React.useState(false)
  const [payment, setPayment] = React.useState<PaymentVoucherKind | null>(null)
  const [preview, setPreview] = React.useState<VoucherPreviewTarget | null>(
    null,
  )
  const [limit, setLimit] = React.useState(PAGE_SIZE)

  const transactionsQuery = useQuery(
    trpc.parties.transactions.queryOptions(
      companyId && isReady
        ? {
            companyId,
            partyId: party.id,
            from: '2000-01-01',
            to: '2099-12-31',
          }
        : skipToken,
    ),
  )
  const rows = [...(transactionsQuery.data?.rows ?? [])].reverse()

  const can = (capability: (typeof capabilities)[number]) =>
    capabilities.includes(capability)
  const isCustomer = party.partyType !== 'supplier'
  const isSupplier = party.partyType !== 'customer'
  const view = balanceView(balance)
  const owes = Number(balance ?? 0) > 0
  const reminder = owes
    ? paymentReminderLink({
        phone: party.whatsappNumber || party.contactPhone,
        partyName: party.name,
        amount: balance ?? '0',
        companyName: company?.tradeName || company?.legalName || '',
        isOverdue: false,
      })
    : null

  const newSale = () =>
    void navigate({ to: '/app/sales/new', search: { party: party.id } })
  const newPurchase = () =>
    void navigate({ to: '/app/purchases/new', search: { party: party.id } })
  const canReceive = isCustomer && can('post_payment')
  const canPay = isSupplier && can('post_payment')
  const canSell = isCustomer && can('post_sales')
  const canBuy = isSupplier && can('post_purchase')

  function openRow(row: PartyStatementRow) {
    if (row.kind === 'sales_invoice' || row.kind === 'purchase_bill') {
      setPreview({
        kind: row.kind === 'sales_invoice' ? 'sales' : 'purchase',
        id: row.id,
        number: row.documentNumber,
      })
    } else if (row.kind === 'receipt' || row.kind === 'payment') {
      void navigate({
        to: '/app/payments/$voucherId/print',
        params: { voucherId: row.id },
      })
    } else if (row.kind === 'credit_note' || row.kind === 'debit_note') {
      void navigate({
        to: '/app/returns',
        search: { mode: row.kind === 'credit_note' ? 'sales' : 'purchase' },
      })
    } else {
      setStatementOpen(true)
    }
  }

  const amountOf = (row: PartyStatementRow) =>
    formatInr(Number(row.debit) > 0 ? row.debit : row.credit)
  const balanceOf = (row: PartyStatementRow) =>
    `${formatInr(row.balance.amount)} ${row.balance.side}`

  const address = [
    party.addressLine1,
    party.addressLine2,
    [party.city, party.pincode].filter(Boolean).join(' '),
    stateLabel(party.stateCode),
  ]
    .filter(Boolean)
    .join(', ')
  const terms =
    paymentTermsOptions.find((term) => term.days === party.paymentTermsDays)
      ?.label ?? `${party.paymentTermsDays} days`

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Button
        className="-ml-2 self-start lg:hidden"
        onClick={onBack}
        type="button"
        variant="ghost"
      >
        <ChevronLeftIcon data-icon="inline-start" />
        All parties
      </Button>
      <section
        aria-label={party.name}
        className="flex flex-col gap-4 rounded-lg border bg-card p-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1.5">
            <h2 className="text-lg font-semibold break-words">{party.name}</h2>
            <div className="flex flex-wrap gap-1.5">
              <Badge variant={partyTypeBadgeIntent(party.partyType)}>
                {partyTypeLabels[party.partyType]}
              </Badge>
              {party.partyGroup ? (
                <Badge variant="neutral">{party.partyGroup}</Badge>
              ) : null}
            </div>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-xs text-muted-foreground">{view.label}</p>
            <p
              className={cn(
                'text-lg font-semibold tabular-nums sm:text-xl',
                view.className,
              )}
            >
              {balance === undefined
                ? '—'
                : formatInr(Math.abs(Number(balance)))}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {canSell ? (
            <Button onClick={newSale} type="button" variant="outline">
              <PlusIcon data-icon="inline-start" />
              New sale
            </Button>
          ) : null}
          {canBuy ? (
            <Button onClick={newPurchase} type="button" variant="outline">
              <PlusIcon data-icon="inline-start" />
              New purchase
            </Button>
          ) : null}
          {canReceive ? (
            <Button
              onClick={() => setPayment('receipt')}
              type="button"
              variant="outline"
            >
              <ArrowDownLeftIcon data-icon="inline-start" />
              Receive payment
            </Button>
          ) : null}
          {canPay ? (
            <Button
              onClick={() => setPayment('payment')}
              type="button"
              variant="outline"
            >
              <ArrowUpRightIcon data-icon="inline-start" />
              Make payment
            </Button>
          ) : null}
          {reminder ? (
            <Button asChild variant="outline">
              <a href={reminder} rel="noreferrer" target="_blank">
                <MessageCircleIcon data-icon="inline-start" />
                Remind on WhatsApp
              </a>
            </Button>
          ) : null}
          <RowMenu
            actions={[
              can('view_reports') && {
                label: 'Statement',
                icon: FileTextIcon,
                onSelect: () => setStatementOpen(true),
              },
              can('manage_masters') && {
                label: 'Edit party',
                icon: PencilIcon,
                onSelect: onEdit,
              },
            ]}
            label={`More actions for ${party.name}`}
            variant="outline"
          />
        </div>

        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-t pt-4 sm:grid-cols-3">
          <DetailFact label="Phone">
            {party.contactPhone ? (
              <a
                className="text-primary hover:underline"
                href={`tel:${party.contactPhone.replace(/[^\d+]/g, '')}`}
              >
                {party.contactPhone}
              </a>
            ) : null}
          </DetailFact>
          <DetailFact label="GSTIN">
            {party.gstin
              ? `${party.gstin}${party.gstType === 'composition' ? ' (composition)' : ''}`
              : 'Not registered'}
          </DetailFact>
          {party.whatsappNumber ? (
            <DetailFact label="WhatsApp">{party.whatsappNumber}</DetailFact>
          ) : null}
          <DetailFact label="Email">{party.contactEmail}</DetailFact>
          <DetailFact label="Payment terms">{terms}</DetailFact>
          <DetailFact label="Credit limit">
            {party.creditLimit ? formatInr(party.creditLimit) : 'No limit'}
          </DetailFact>
          <DetailFact label="Address">{address}</DetailFact>
        </dl>
      </section>

      <h3 className="text-sm font-semibold">Transactions</h3>
      <DataList
        card={(row) => ({
          title: formatStatementKind(row.kind),
          subtitle: [formatMediumDate(row.date), row.documentNumber]
            .filter(Boolean)
            .join(' · '),
          amount: amountOf(row),
          amountNote: balanceOf(row),
        })}
        columns={[
          {
            id: 'type',
            header: 'Type',
            cell: (row) => formatStatementKind(row.kind),
          },
          {
            id: 'date',
            header: 'Date',
            cell: (row) => formatMediumDate(row.date),
          },
          {
            id: 'number',
            header: 'Number',
            cell: (row) => row.documentNumber || '—',
          },
          { id: 'amount', header: 'Amount', align: 'right', cell: amountOf },
          { id: 'balance', header: 'Balance', align: 'right', cell: balanceOf },
        ]}
        empty={{
          title: 'No transactions yet',
          icon: ReceiptTextIcon,
          action: canSell ? (
            <Button onClick={newSale} type="button" variant="outline">
              New sale
            </Button>
          ) : canBuy ? (
            <Button onClick={newPurchase} type="button" variant="outline">
              New purchase
            </Button>
          ) : undefined,
        }}
        error={transactionsQuery.error}
        hasMore={rows.length > limit}
        loading={transactionsQuery.isPending}
        onLoadMore={() => setLimit((current) => current + PAGE_SIZE)}
        onOpen={openRow}
        onRetry={() => void transactionsQuery.refetch()}
        rowKey={(row) => `${row.kind}-${row.id}`}
        rowLabel={(row) => row.documentNumber || formatStatementKind(row.kind)}
        rows={rows.slice(0, limit)}
      />

      <PartyStatementSheet
        onOpenChange={setStatementOpen}
        party={statementOpen ? party : null}
      />
      <VoucherPreviewSheet
        intent="view"
        onOpenChange={(open) => {
          if (!open) setPreview(null)
        }}
        open={preview !== null}
        target={preview}
      />
      {payment ? (
        <PaymentVoucherSheet
          key={`${payment}-${party.id}`}
          kind={payment}
          onOpenChange={(open) => {
            if (!open) setPayment(null)
          }}
          open
          prefill={{ partyId: party.id }}
        />
      ) : null}
    </div>
  )
}
