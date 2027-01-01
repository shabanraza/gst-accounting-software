import * as React from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ChevronRightIcon,
  PlusIcon,
  PrinterIcon,
  ScanBarcodeIcon,
  Settings2Icon,
  UserRoundIcon,
  XIcon,
} from 'lucide-react'
import { toast } from 'sonner'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#/components/ui/alert-dialog.tsx'
import { Button } from '#/components/ui/button.tsx'
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '#/components/ui/empty.tsx'
import { Kbd } from '#/components/ui/kbd.tsx'
import { Label } from '#/components/ui/label.tsx'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#/components/ui/popover.tsx'
import { useSidebar } from '#/components/ui/sidebar.tsx'
import { Switch } from '#/components/ui/switch.tsx'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group.tsx'
import { AmountField } from '#/features/accounting/components/amount-field.tsx'
import {
  isValidStateCode,
  partyStateForRegion,
  partySupplyDefaults,
  resolveStateCode,
} from '#/features/accounting/voucher-math.ts'
import { trackEvent } from '#/features/analytics/events.ts'
import { uqcForUnit } from '#/features/app-shell/data/india-masters.ts'
import { getFormErrorMessage } from '#/features/app-shell/form-error.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import {
  toPrintCompany,
  toPrintParty,
} from '#/features/documents/voucher-print-mappers.ts'
import { isExportSupply } from '#/features/gst/export-supply.ts'
import { CreateItemDialog } from '#/features/inventory/components/create-item-dialog.tsx'
import { HandsetDialog } from '#/features/inventory/components/handset-dialog.tsx'
import { CreatePartyDialog } from '#/features/parties/components/create-party-dialog.tsx'
import {
  useItemsList,
  usePartiesList,
} from '#/features/masters/use-master-data.ts'
import {
  CounterCart,
  cartCellId,
} from '#/features/sales/components/counter-cart.tsx'
import { CounterCustomerDialog } from '#/features/sales/components/counter-customer.tsx'
import { PrintedReceipt } from '#/features/sales/components/counter-receipt.tsx'
import {
  repriceForBuyer,
  repriceLines,
  resolveSalePrice,
} from '#/features/inventory/sale-price.ts'
import { useCompanySettings } from '#/features/settings/use-company-settings.ts'
import { CounterSearch } from '#/features/sales/components/counter-search.tsx'
import { PaymentLines } from '#/features/sales/components/payment-lines.tsx'
import {
  addItem,
  closeCounterBill,
  counterTotals,
  findCounterProblem,
  needsAddress,
  isSellable,
  openCounterBill,
  patchCounterBill,
  restoreCounterSettings,
  restoreCounterState,
  scanIntoBill,
} from '#/features/sales/counter-bill.ts'
import { buildInvoicePrintDocument } from '#/features/sales/invoice-print-service.ts'
import {
  newPaymentDraft,
  paymentDraftInputs,
  quickCashAmounts,
  settlePaymentDrafts,
} from '#/features/sales/sale-payments.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { cn } from '#/lib/utils.ts'

import type { VoucherLineDraft } from '#/features/accounting/voucher-math.ts'
import type { CompanyRecord } from '#/features/companies/company-service.ts'
import type { ItemRecord } from '#/features/inventory/item-service.ts'
import type { CartField } from '#/features/sales/components/counter-cart.tsx'
import type { CounterReceiptData } from '#/features/sales/components/counter-receipt.tsx'
import type {
  CounterBill,
  CounterHandset,
  CounterProblem,
  CounterSettings,
  CounterState,
} from '#/features/sales/counter-bill.ts'

const MAX_OPEN_BILLS = 10

export function CounterBillingPage() {
  const { companyId, company, isReady } = useWorkspace()
  if (!isReady || !companyId || !company) return null
  return <Counter company={company} companyId={companyId} key={companyId} />
}

/** Today where the shop is, not in UTC. */
function localToday() {
  return new Intl.DateTimeFormat('en-CA').format(new Date())
}

function Counter({
  company,
  companyId,
}: {
  company: CompanyRecord
  companyId: string
}) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { activeFinancialYearId, ledgerBySystemKey, godowns, capabilities } =
    useWorkspace()
  const itemsQuery = useItemsList()
  const partiesQuery = usePartiesList()
  const items = itemsQuery.data
  const activeItems = items.filter((item) => item.isActive !== false)
  const companySettings = useCompanySettings()
  const parties = partiesQuery.data
  const tracksImei = (itemId: string) =>
    Boolean(items.find((item) => item.id === itemId)?.tracksImei)
  const handsetsQuery = useQuery({
    ...trpc.inventory.listHandsets.queryOptions({ companyId }),
    enabled: items.some((item) => item.tracksImei),
    // Another counter may have sold one since the last bill.
    staleTime: 0,
  })
  const handsets: Array<CounterHandset> = handsetsQuery.data ?? []
  const stockQuery = useQuery(
    trpc.inventory.listStockBalances.queryOptions({ companyId }),
  )
  const stockByItem = new Map(
    (stockQuery.data ?? []).map((row) => [row.itemId, row.quantity]),
  )

  const stateKey = `hisaabkro.counter.${companyId}`
  const settingsKey = `hisaabkro.counter-settings.${companyId}`
  const [state, setState] = React.useState<CounterState>(() =>
    restoreCounterState(window.localStorage.getItem(stateKey)),
  )
  const [settings, setSettings] = React.useState<CounterSettings>(() =>
    restoreCounterSettings(window.localStorage.getItem(settingsKey)),
  )
  React.useEffect(() => {
    window.localStorage.setItem(stateKey, JSON.stringify(state))
  }, [state, stateKey])
  React.useEffect(() => {
    window.localStorage.setItem(settingsKey, JSON.stringify(settings))
  }, [settings, settingsKey])

  const bill =
    state.bills.find((entry) => entry.id === state.activeId) ?? state.bills[0]
  const patchBill = (patch: Partial<CounterBill>) =>
    setState((current) => patchCounterBill(current, bill.id, patch))

  const [selectedKey, setSelectedKey] = React.useState<string | null>(null)
  const [scanError, setScanError] = React.useState<string | null>(null)
  const [showProblem, setShowProblem] = React.useState(false)
  const [saveError, setSaveError] = React.useState<string | null>(null)
  const [imeiLineKey, setImeiLineKey] = React.useState<string | null>(null)
  const [customerOpen, setCustomerOpen] = React.useState(false)
  const [addressOpen, setAddressOpen] = React.useState(false)
  const [itemCreateOpen, setItemCreateOpen] = React.useState(false)
  const [discountOpen, setDiscountOpen] = React.useState(false)
  const [closing, setClosing] = React.useState<CounterBill | null>(null)
  const [lastBill, setLastBill] = React.useState<CounterReceiptData | null>(
    null,
  )
  const [printing, setPrinting] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const savingRef = React.useRef(false)
  const scanRef = React.useRef<HTMLInputElement>(null)

  const postSale = useMutation(trpc.sales.postInvoice.mutationOptions())
  const ensureWalkIn = useMutation(trpc.parties.ensureWalkIn.mutationOptions())

  // The counter takes the whole width; the menu comes back on leaving.
  const { open: menuOpen, setOpen: setMenuOpen } = useSidebar()
  React.useEffect(() => {
    if (!menuOpen) return
    setMenuOpen(false)
    return () => setMenuOpen(true)
  }, [])

  // On a phone the keyboard would cover the bill, so it waits for a tap there.
  const focusScan = React.useCallback(() => {
    if (window.matchMedia('(pointer: coarse)').matches) return
    requestAnimationFrame(() => scanRef.current?.focus())
  }, [])
  React.useEffect(focusScan, [focusScan, state.activeId])

  const godown =
    (godowns.find((entry) => entry.isDefault) ?? godowns.at(0))?.name ?? ''
  const customers = parties.filter(
    (party) => party.partyType !== 'supplier' && !party.isWalkIn,
  )
  const customer =
    customers.find((party) => party.id === bill.customerId) ?? null
  const companyState = resolveStateCode(company.stateCode)
  const supply = partySupplyDefaults(
    customer?.stateCode ?? companyState,
    companyState,
  )
  const chargesGst =
    Boolean(company.gstin?.trim()) && !isExportSupply(supply.placeOfSupply)
  const { lines, billDiscount, roundOff, totals } = counterTotals(bill, {
    ...supply,
    companyState,
    chargesGst,
    taxMode: settings.taxMode,
    roundOff: settings.roundOff,
  })
  const total = totals.grandTotal
  const payable = Number(total) > 0 ? total : '0.00'
  const settlement = settlePaymentDrafts(payable, bill.payments)
  const quantity = lines.reduce(
    (sum, line) => sum + (Number(line.quantity) || 0),
    0,
  )
  const problem = findCounterProblem(bill, {
    total,
    due: settlement.due,
    paymentError: settlement.error,
    tracksImei,
    customer: customer && {
      name: customer.name,
      gstin: customer.gstin,
      hasAddress: Boolean(
        customer.billingAddress?.trim() || customer.addressLine1?.trim(),
      ),
    },
  })
  const shownProblem = showProblem ? problem : null
  const selected = bill.lines.find((line) => line.key === selectedKey)
  const activeLine = selected ?? bill.lines.at(-1)

  const priceListId = customer?.priceListId ?? null
  const priceListQuery = useQuery({
    ...trpc.inventory.listPriceListItems.queryOptions({
      companyId,
      priceListId: priceListId ?? '',
    }),
    enabled: priceListId !== null,
  })
  const listRates = new Map(
    priceListId
      ? (priceListQuery.data ?? []).map((entry) => [entry.itemId, entry.rate])
      : [],
  )
  const priceContext = (itemId: string, taxMode = settings.taxMode) => ({
    // Without GST on the bill, a price that includes it is charged whole.
    taxMode: chargesGst ? taxMode : ('inclusive' as const),
    listRate: listRates.get(itemId),
    wholesale: customer?.wholesalePrice,
  })
  const priceOf = (item: ItemRecord) =>
    resolveSalePrice(item, '1', priceContext(item.id))
  const itemById = (id: string) => items.find((item) => item.id === id)
  // A list that arrives after its customer was chosen still applies.
  const repriceOnListRef = React.useRef(false)
  const priceListData = priceListQuery.data
  React.useEffect(() => {
    if (!repriceOnListRef.current || !priceListData) return
    repriceOnListRef.current = false
    patchBill({
      lines: repriceLines(
        bill.lines,
        bill.lines,
        itemById,
        (id) => ({ ...priceContext(id), listRate: undefined }),
        (id) => priceContext(id),
      ),
    })
  }, [priceListData, priceListId])
  /** Lines still at the item's own price follow their quantity. */
  const reprice = (next: Array<VoucherLineDraft>) =>
    repriceLines(bill.lines, next, itemById, (id) => priceContext(id))

  function lineFields(item: ItemRecord) {
    return {
      itemId: item.id,
      itemName: item.name,
      hsnCode: item.hsnCode,
      gstRate: item.gstRate,
      unit: item.baseUnit,
      unitFactor: '1',
      uqc: uqcForUnit(item.baseUnit),
      ...priceOf(item),
      godownName: godown,
      imeis: [],
    }
  }

  function applyLines(next: Array<VoucherLineDraft>, lineKey: string) {
    patchBill({ lines: reprice(next) })
    setSelectedKey(lineKey)
    setScanError(null)
    setSaveError(null)
  }

  function scan(code: string, counter = state) {
    const result = scanIntoBill(counter, code, {
      items: activeItems,
      handsets,
      godownName: godown,
      lineFields,
    })
    if (result.kind === 'unknown') {
      // A long number is a scan, so say so instead of searching names for it.
      if (!/^\d{8,}$/.test(code.trim())) return false
      if (sellable.some((unit) => `${unit.imei1} ${unit.imei2}`.includes(code)))
        return false
      setScanError(`No item has the code ${code.trim()}.`)
      return false
    }
    if (result.kind === 'refused') {
      setScanError(result.message)
      return true
    }
    const line = result.lines.find((entry) => entry.key === result.lineKey)
    applyLines(result.lines, result.lineKey)
    // A phone found by its barcode still needs its IMEI.
    if (
      line &&
      tracksImei(line.itemId) &&
      Number(line.quantity) !== line.imeis?.length
    ) {
      setImeiLineKey(line.key)
    }
    return true
  }

  function pickItem(item: ItemRecord, handset?: CounterHandset) {
    if (handset) {
      scan(handset.imei1)
      focusScan()
      return
    }
    if (item.tracksImei) {
      const existing = bill.lines.find((line) => line.itemId === item.id)
      const added = existing
        ? { lines: bill.lines, lineKey: existing.key }
        : addItem(bill.lines, lineFields(item))
      applyLines(added.lines, added.lineKey)
      setImeiLineKey(added.lineKey)
      return
    }
    const added = addItem(bill.lines, lineFields(item))
    applyLines(added.lines, added.lineKey)
    focusScan()
  }

  function removeLine(key: string) {
    patchBill({ lines: bill.lines.filter((line) => line.key !== key) })
    setSelectedKey(null)
    focusScan()
  }

  function patchLine(key: string, patch: Partial<VoucherLineDraft>) {
    setSaveError(null)
    setState((current) =>
      patchCounterBill(current, bill.id, {
        lines: reprice(
          bill.lines.map((line) =>
            line.key === key ? { ...line, ...patch } : line,
          ),
        ),
      }),
    )
  }

  /** A price that includes GST is taken apart when rates are without it. */
  function changeSettings(next: CounterSettings) {
    setSettings(next)
    if (next.taxMode === settings.taxMode) return
    setState((current) => ({
      ...current,
      bills: current.bills.map((entry) => ({
        ...entry,
        lines: repriceLines(
          entry.lines,
          entry.lines,
          itemById,
          (id) => priceContext(id),
          (id) => priceContext(id, next.taxMode),
        ),
      })),
    }))
  }

  function editLine(field: CartField) {
    if (!activeLine) return
    setSelectedKey(activeLine.key)
    if (field === 'quantity' && tracksImei(activeLine.itemId)) {
      setImeiLineKey(activeLine.key)
      return
    }
    document.getElementById(cartCellId(activeLine.key, field))?.focus()
  }

  function closeImeis() {
    // Leaving without choosing a phone takes the empty line off again.
    const line = bill.lines.find((entry) => entry.key === imeiLineKey)
    if (line && !line.imeis?.length) removeLine(line.key)
    setImeiLineKey(null)
    focusScan()
  }

  function openBill() {
    if (state.bills.length >= MAX_OPEN_BILLS) {
      toast.error(`Up to ${MAX_OPEN_BILLS} bills can be open. Close one first.`)
      return
    }
    showBill(openCounterBill(state))
  }

  function showBill(next: CounterState) {
    setState(next)
    setSelectedKey(null)
    setScanError(null)
    setSaveError(null)
    setShowProblem(false)
    setDiscountOpen(false)
  }

  function requestClose(entry: CounterBill) {
    if (entry.lines.length > 0) setClosing(entry)
    else showBill(closeCounterBill(state, entry.id))
  }

  function focusProblem(found: CounterProblem) {
    if (found.at === 'scan') scanRef.current?.focus()
    else if (found.at === 'imei') setImeiLineKey(found.lineKey ?? null)
    else if (found.at === 'customer') {
      document.getElementById('counter-customer')?.focus()
    } else if (found.at === 'payment') {
      document.getElementById('counter-payment-0')?.focus()
    } else if (found.at === 'bill') setDiscountOpen(true)
    else if (found.lineKey) {
      const field = found.at === 'discount' ? 'discountPercent' : found.at
      document.getElementById(cartCellId(found.lineKey, field))?.focus()
    }
  }

  async function save(print: boolean) {
    if (savingRef.current) return
    setShowProblem(true)
    setSaveError(null)
    if (problem) {
      focusProblem(problem)
      return
    }
    const {
      sales: salesAccountId,
      output_gst: outputGstAccountId,
      customer_receivable: receivableAccountId,
      cash: cashAccountId,
    } = ledgerBySystemKey
    if (
      !salesAccountId ||
      !outputGstAccountId ||
      !receivableAccountId ||
      !cashAccountId ||
      !activeFinancialYearId ||
      !isValidStateCode(companyState)
    ) {
      setSaveError('Finish the company details in Settings before billing.')
      return
    }

    savingRef.current = true
    setSaving(true)
    try {
      const party =
        customer ??
        parties.find((entry) => entry.isWalkIn) ??
        (await ensureWalkIn.mutateAsync({ companyId, stateCode: companyState }))
      const invoice = await postSale.mutateAsync({
        companyId,
        companyStateCode: companyState,
        companyGstin: company.gstin,
        companyAddressLine1: company.addressLine1,
        companyAddressLine2: company.addressLine2,
        companyCity: company.city,
        companyPincode: company.pincode,
        customerId: party.id,
        customerStateCode: partyStateForRegion(
          supply.region,
          supply.placeOfSupply,
          companyState,
        ),
        placeOfSupply: supply.placeOfSupply,
        financialYearId: activeFinancialYearId,
        series: companySettings.prefixes.sales,
        invoiceDate: localToday(),
        paymentMode: 'credit',
        payments: paymentDraftInputs(total, bill.payments),
        taxMode: settings.taxMode,
        roundOff,
        billDiscount,
        godownName: godown || undefined,
        salesAccountId,
        outputGstAccountId,
        receivableAccountId,
        cashAccountId,
        cogsAccountId: ledgerBySystemKey.cogs,
        stockAccountId: ledgerBySystemKey.stock_in_hand,
        lines: bill.lines.map((line) => ({
          itemId: line.itemId,
          description: line.itemName,
          quantity: line.quantity,
          unit: line.unit,
          unitFactor: line.unitFactor,
          rate: line.rate,
          gstRate: line.gstRate,
          discountPercent: line.discountPercent || '0',
          godownName: line.godownName || undefined,
          imeis: tracksImei(line.itemId) ? line.imeis : undefined,
        })),
      })
      trackEvent('sales_invoice_created')
      setLastBill({
        document: buildInvoicePrintDocument({
          invoice,
          company: toPrintCompany(company),
          customer: toPrintParty(party),
          itemById: new Map(items.map((item) => [item.id, item])),
        }),
        customerName: customer?.name ?? null,
        change: settlement.change,
      })
      // The sale is saved; only the bill it came from leaves the counter.
      setState((current) => closeCounterBill(current, bill.id))
      setSelectedKey(null)
      setShowProblem(false)
      setScanError(null)
      setDiscountOpen(false)
      if (print) setPrinting(true)
      toast.success(`${invoice.invoiceNumber} saved`)
      for (const queryKey of [
        trpc.sales.pathKey(),
        trpc.inventory.pathKey(),
        trpc.parties.pathKey(),
        trpc.payments.pathKey(),
      ]) {
        void queryClient.invalidateQueries({ queryKey })
      }
      focusScan()
    } catch (error) {
      setSaveError(getFormErrorMessage(error, 'The bill was not saved.'))
      void queryClient.invalidateQueries({ queryKey: trpc.inventory.pathKey() })
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const dialogOpen =
    customerOpen ||
    addressOpen ||
    itemCreateOpen ||
    closing !== null ||
    imeiLineKey !== null

  const onKeyDown = React.useEffectEvent((event: KeyboardEvent) => {
    if (
      dialogOpen ||
      document.querySelector('[role="dialog"], [role="menu"]')
    ) {
      return
    }
    const command = event.ctrlKey || event.metaKey
    const run = (action: () => void) => {
      event.preventDefault()
      action()
    }
    if (command && !event.altKey && !event.shiftKey) {
      const key = event.key.toLowerCase()
      if (key === 'p') run(() => void save(true))
      if (key === 's') run(() => void save(false))
      return
    }
    if (event.altKey || event.shiftKey || command) return
    switch (event.key) {
      case 'F2':
        return run(() => editLine('quantity'))
      case 'F3':
        return run(() => editLine('discountPercent'))
      case 'F4':
        return run(() => activeLine && removeLine(activeLine.key))
      case 'F8':
        return run(openBill)
      case 'F9':
        return run(() => setDiscountOpen(true))
      case 'F10':
        return run(() => document.getElementById('counter-payment-0')?.focus())
      case 'F11':
        return run(() => setCustomerOpen(true))
    }
    // Typing or scanning with the cursor nowhere goes to the scan box.
    if (event.key.length === 1 && document.activeElement === document.body) {
      scanRef.current?.focus()
    }
  })
  React.useEffect(() => {
    const listener = (event: KeyboardEvent) => onKeyDown(event)
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  }, [])

  const sellable = handsets.filter(
    (unit) =>
      isSellable(unit, godown) &&
      !state.bills.some((entry) =>
        entry.lines.some((line) =>
          line.imeis?.some((held) => held.imei1 === unit.imei1),
        ),
      ),
  )
  const imeiLine = bill.lines.find((line) => line.key === imeiLineKey)
  const imeiChoices = imeiLine
    ? handsets.filter(
        (unit) =>
          unit.itemId === imeiLine.itemId &&
          (sellable.includes(unit) ||
            imeiLine.imeis?.some((held) => held.imei1 === unit.imei1)),
      )
    : []
  const cashDraft = bill.payments.find((draft) => draft.mode === 'cash')
  const quickCash =
    bill.payments.length === 1 && cashDraft ? quickCashAmounts(payable) : []

  const footerError =
    saveError ??
    (shownProblem && shownProblem.at !== 'customer'
      ? shownProblem.message
      : null)
  const footer = (
    <>
      {footerError ? (
        <p className="text-xs text-destructive" role="alert">
          {footerError}
        </p>
      ) : null}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
        <Button
          className="h-10 text-sm"
          disabled={saving}
          onClick={() => void save(true)}
          type="button"
        >
          <PrinterIcon data-icon="inline-start" />
          {saving ? 'Saving…' : 'Save & print'}
          <Kbd className="hidden bg-primary-foreground/15 text-primary-foreground md:inline-flex">
            Ctrl P
          </Kbd>
        </Button>
        <Button
          className="h-10 text-sm"
          disabled={saving}
          onClick={() => void save(false)}
          type="button"
          variant="outline"
        >
          Save & new
          <Kbd className="hidden md:inline-flex">Ctrl S</Kbd>
        </Button>
      </div>
    </>
  )

  return (
    <div className="flex h-[calc(100svh-2.75rem)] flex-none flex-col gap-3 overflow-y-auto p-3 pb-0 md:h-[calc(100svh-3.75rem)] lg:overflow-hidden lg:pb-3">
      <div className="flex items-center gap-2" data-ui="chrome">
        <h1 className="sr-only">Counter billing</h1>
        <div
          aria-label="Open bills"
          className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto"
          role="tablist"
        >
          {state.bills.map((entry) => {
            const isActive = entry.id === bill.id
            const name = customers.find(
              (party) => party.id === entry.customerId,
            )?.name
            return (
              <div
                className={cn(
                  'flex h-9 shrink-0 items-center rounded-lg pr-1 text-sm',
                  isActive
                    ? 'bg-card font-medium shadow-(--elevation-1)'
                    : 'text-muted-foreground hover:bg-card/60',
                )}
                key={entry.id}
              >
                <button
                  aria-selected={isActive}
                  className="h-full max-w-44 truncate rounded-lg pr-1 pl-3"
                  onClick={() => showBill({ ...state, activeId: entry.id })}
                  role="tab"
                  type="button"
                >
                  Bill {entry.number}
                  {name ? ` · ${name}` : ''}
                </button>
                {state.bills.length > 1 || entry.lines.length > 0 ? (
                  <Button
                    aria-label={`Close bill ${entry.number}`}
                    onClick={() => requestClose(entry)}
                    size="icon-sm"
                    type="button"
                    variant="ghost"
                  >
                    <XIcon />
                  </Button>
                ) : (
                  <span className="w-2" />
                )}
              </div>
            )
          })}
          <Button
            className="h-9 shrink-0"
            onClick={openBill}
            type="button"
            variant="ghost"
          >
            <PlusIcon data-icon="inline-start" />
            New bill
            <Kbd className="hidden md:inline-flex">F8</Kbd>
          </Button>
        </div>
        <CounterSettingsMenu
          chargesGst={Boolean(company.gstin?.trim())}
          onChange={changeSettings}
          settings={settings}
        />
      </div>

      <div className="grid flex-1 content-start gap-3 lg:min-h-0 lg:content-stretch lg:grid-cols-[minmax(0,1fr)_21rem]">
        <section className="flex min-h-0 min-w-0 flex-col gap-3">
          <CounterSearch
            error={scanError}
            handsets={sellable}
            inputRef={scanRef}
            items={activeItems}
            onCreate={
              capabilities.includes('manage_inventory')
                ? () => setItemCreateOpen(true)
                : undefined
            }
            onPick={pickItem}
            onScan={scan}
            onTyping={() => setScanError(null)}
            rateFor={(item) => priceOf(item).rate}
            stockByItem={stockByItem}
          />
          <div className="flex min-h-0 flex-1 flex-col rounded-lg bg-card shadow-(--elevation-1)">
            <div className="min-h-0 flex-1 lg:overflow-y-auto">
              {bill.lines.length > 0 ? (
                <CounterCart
                  lines={lines}
                  onChooseImeis={setImeiLineKey}
                  onDone={focusScan}
                  onScanned={(code, key, restore) => {
                    const restored = patchCounterBill(state, bill.id, {
                      lines: bill.lines.map((line) =>
                        line.key === key ? { ...line, ...restore } : line,
                      ),
                    })
                    setState(restored)
                    scan(code, restored)
                    focusScan()
                  }}
                  onPatch={patchLine}
                  onRemove={removeLine}
                  onSelect={setSelectedKey}
                  problem={shownProblem}
                  selectedKey={activeLine?.key ?? null}
                  showsGst={chargesGst}
                  stockOf={(itemId) =>
                    stockQuery.data &&
                    items.find((item) => item.id === itemId)?.tracksInventory
                      ? Number(stockByItem.get(itemId) ?? 0)
                      : null
                  }
                  tracksImei={tracksImei}
                />
              ) : (
                <Empty className="h-full py-10 lg:py-16">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <ScanBarcodeIcon />
                    </EmptyMedia>
                    <EmptyTitle>
                      {itemsQuery.isLoading
                        ? 'Loading items…'
                        : itemsQuery.isError
                          ? 'Could not load items'
                          : 'No items on this bill'}
                    </EmptyTitle>
                  </EmptyHeader>
                  {itemsQuery.isError ? (
                    <Button
                      onClick={() =>
                        void queryClient.invalidateQueries({
                          queryKey: trpc.inventory.pathKey(),
                        })
                      }
                      type="button"
                      variant="outline"
                    >
                      Try again
                    </Button>
                  ) : null}
                </Empty>
              )}
            </div>
            <div className="hidden flex-wrap gap-2 border-t p-2 lg:flex">
              <LineButton
                disabled={!activeLine}
                label="Quantity"
                onClick={() => editLine('quantity')}
                shortcut="F2"
              />
              <LineButton
                disabled={!activeLine}
                label="Discount"
                onClick={() => editLine('discountPercent')}
                shortcut="F3"
              />
              <LineButton
                disabled={!activeLine}
                label="Remove"
                onClick={() => activeLine && removeLine(activeLine.key)}
                shortcut="F4"
              />
            </div>
          </div>
        </section>

        <aside className="flex min-h-0 min-w-0 flex-col rounded-lg bg-card shadow-(--elevation-1)">
          <div className="flex min-h-0 flex-1 flex-col divide-y lg:overflow-y-auto">
            <div className="p-3">
              <button
                aria-describedby={
                  shownProblem?.at === 'customer'
                    ? 'counter-customer-error'
                    : undefined
                }
                className={cn(
                  'flex w-full items-center gap-3 rounded-md border p-2 text-left text-sm outline-none hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30',
                  shownProblem?.at === 'customer' && 'border-destructive',
                )}
                id="counter-customer"
                onClick={() => setCustomerOpen(true)}
                type="button"
              >
                <UserRoundIcon className="size-4 shrink-0 text-muted-foreground" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium">
                    {customer?.name ?? 'Walk-in customer'}
                  </span>
                  {customer?.contactPhone || customer?.gstin ? (
                    <span className="truncate text-xs text-muted-foreground tabular-nums">
                      {[customer.contactPhone, customer.gstin]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  ) : null}
                </span>
                <Kbd className="hidden md:inline-flex">F11</Kbd>
                <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
              </button>
              {shownProblem?.at === 'customer' ? (
                <p
                  className="mt-1.5 text-xs text-destructive"
                  id="counter-customer-error"
                  role="alert"
                >
                  {shownProblem.message}
                  {customer && capabilities.includes('manage_masters') ? (
                    <Button
                      className="ml-1 h-auto p-0"
                      onClick={() => setAddressOpen(true)}
                      type="button"
                      variant="link"
                    >
                      Add address
                    </Button>
                  ) : null}
                </p>
              ) : null}
            </div>

            <dl className="flex flex-col gap-1.5 p-3 text-sm">
              <TotalRow
                label={`Items ${lines.length} · Qty ${Number(quantity.toFixed(3))}`}
                value={formatInr(totals.taxableAmount)}
              />
              {chargesGst ? (
                <TotalRow
                  label={supply.region === 'local' ? 'GST' : 'IGST'}
                  value={formatInr(totals.totalGstAmount)}
                />
              ) : null}
              {discountOpen || Number(bill.billDiscount) > 0 ? (
                <div className="py-1">
                  <BillDiscountField
                    bill={bill}
                    error={
                      shownProblem?.at === 'bill' ? shownProblem.message : null
                    }
                    onChange={patchBill}
                    onDone={focusScan}
                  />
                </div>
              ) : (
                <Button
                  className="-ml-2 self-start"
                  onClick={() => setDiscountOpen(true)}
                  type="button"
                  variant="ghost"
                >
                  <PlusIcon data-icon="inline-start" />
                  Bill discount
                  <Kbd className="hidden md:inline-flex">F9</Kbd>
                </Button>
              )}
              {billDiscount !== '0.00' &&
              bill.billDiscountMode === 'percent' ? (
                <TotalRow
                  label="Bill discount"
                  value={`− ${formatInr(billDiscount)}`}
                />
              ) : null}
              {roundOff !== '0.00' ? (
                <TotalRow label="Round off" value={formatInr(roundOff)} />
              ) : null}
              <div className="flex items-baseline justify-between gap-3 border-t pt-2">
                <dt className="font-medium">Total</dt>
                <dd className="text-2xl font-semibold tabular-nums">
                  {formatInr(total)}
                </dd>
              </div>
            </dl>

            <div className="flex flex-col gap-3 p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Payment received</span>
                <Kbd className="hidden md:inline-flex">F10</Kbd>
              </div>
              <PaymentLines
                drafts={bill.payments}
                error={settlement.error}
                id="counter-payment"
                onChange={(payments) => patchBill({ payments })}
                onEnter={() => scanRef.current?.focus()}
                size="lg"
                total={payable}
              />
              {quickCash.length > 0 && cashDraft ? (
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    onClick={() =>
                      patchBill({ payments: [{ ...cashDraft, amount: null }] })
                    }
                    type="button"
                    variant="secondary"
                  >
                    Exact
                  </Button>
                  {quickCash.map((amount) => (
                    <Button
                      className="tabular-nums"
                      key={amount}
                      onClick={() =>
                        patchBill({ payments: [{ ...cashDraft, amount }] })
                      }
                      type="button"
                      variant="secondary"
                    >
                      ₹{Number(amount).toLocaleString('en-IN')}
                    </Button>
                  ))}
                </div>
              ) : null}
              {customer &&
              Number(payable) > 0 &&
              Number(settlement.received) > 0 ? (
                <Button
                  className="self-start"
                  onClick={() =>
                    patchBill({ payments: [newPaymentDraft('cash', '0')] })
                  }
                  type="button"
                  variant="outline"
                >
                  Full amount on credit
                </Button>
              ) : null}
              {Number(settlement.change) > 0 ? (
                <BigRow
                  label="Change to return"
                  value={formatInr(settlement.change)}
                />
              ) : Number(settlement.due) > 0 && !settlement.error ? (
                <BigRow label="Balance due" value={formatInr(settlement.due)} />
              ) : null}
            </div>

            {lastBill ? (
              <div className="flex items-center gap-2 p-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="truncate">
                    Last bill {lastBill.document.documentNumber}
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {formatInr(lastBill.document.totalAmount)}
                    {Number(lastBill.change) > 0
                      ? ` · Change ${formatInr(lastBill.change)}`
                      : ''}
                  </p>
                </div>
                <Button
                  onClick={() => setPrinting(true)}
                  type="button"
                  variant="outline"
                >
                  <PrinterIcon data-icon="inline-start" />
                  Print
                </Button>
              </div>
            ) : null}
          </div>
          <div className="hidden flex-col gap-2 border-t p-3 lg:flex">
            {footer}
          </div>
        </aside>
      </div>
      <div className="sticky bottom-0 z-20 -mx-3 flex flex-col gap-2 border-t bg-card p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] lg:hidden">
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">
            {settlement.change !== '0.00'
              ? `Change ${formatInr(settlement.change)}`
              : 'Total'}
          </span>
          <span className="text-lg font-semibold tabular-nums">
            {formatInr(total)}
          </span>
        </div>
        {footer}
      </div>

      <CounterCustomerDialog
        customers={customers}
        newCustomer={
          capabilities.includes('manage_masters') &&
          ledgerBySystemKey.customer_receivable
            ? {
                companyId,
                stateCode: companyState,
                receivableAccountId: ledgerBySystemKey.customer_receivable,
              }
            : null
        }
        onOpenChange={setCustomerOpen}
        onSelect={(next) => {
          const nextListId = next?.priceListId ?? null
          repriceOnListRef.current =
            nextListId !== null && nextListId !== priceListId
          patchBill({
            customerId: next?.id ?? null,
            lines: repriceForBuyer(bill.lines, itemById, priceContext, {
              wholesale: Boolean(next?.wholesalePrice),
              keepsPriceList: (next?.priceListId ?? null) === priceListId,
            }),
          })
          setSaveError(null)
          focusScan()
        }}
        needsAddress={needsAddress(total)}
        open={customerOpen}
      />
      {customer ? (
        <CreatePartyDialog
          key={customer.id}
          onOpenChange={setAddressOpen}
          open={addressOpen}
          party={customer}
        />
      ) : null}
      <CreateItemDialog
        onCreated={(item) => pickItem(item)}
        onOpenChange={setItemCreateOpen}
        open={itemCreateOpen}
      />
      {imeiLine ? (
        <HandsetDialog
          available={imeiChoices}
          itemName={imeiLine.itemName}
          key={imeiLine.key}
          onClose={closeImeis}
          onSave={(imeis) => {
            if (imeis.length === 0) removeLine(imeiLine.key)
            else {
              patchLine(imeiLine.key, {
                imeis,
                quantity: String(imeis.length),
              })
            }
            setImeiLineKey(null)
            focusScan()
          }}
          value={imeiLine.imeis ?? []}
        />
      ) : null}
      <AlertDialog
        onOpenChange={(next) => {
          if (!next) setClosing(null)
        }}
        open={closing !== null}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Close bill {closing?.number}?</AlertDialogTitle>
            <AlertDialogDescription>
              Its {closing?.lines.length === 1 ? 'item' : 'items'} will be
              removed. Nothing has been saved.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep bill</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (closing) showBill(closeCounterBill(state, closing.id))
                setClosing(null)
              }}
            >
              Close bill
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {printing && lastBill ? (
        <PrintedReceipt
          {...lastBill}
          onReady={() => {
            window.print()
            setPrinting(false)
            focusScan()
          }}
          width={settings.receiptWidth}
        />
      ) : null}
    </div>
  )
}

function LineButton({
  label,
  shortcut,
  ...props
}: React.ComponentProps<typeof Button> & { label: string; shortcut: string }) {
  return (
    <Button className="h-8" type="button" variant="outline" {...props}>
      {label}
      <Kbd>{shortcut}</Kbd>
    </Button>
  )
}

function TotalRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  )
}

function BigRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 rounded-md bg-muted px-3 py-2">
      <span className="text-sm">{label}</span>
      <span className="text-lg font-semibold tabular-nums">{value}</span>
    </div>
  )
}

function BillDiscountField({
  bill,
  error,
  onChange,
  onDone,
}: {
  bill: CounterBill
  error: string | null
  onChange: (patch: Partial<CounterBill>) => void
  onDone: () => void
}) {
  const ref = React.useRef<HTMLDivElement>(null)
  // Opened by F9 or its button, so the amount is typed straight away.
  React.useEffect(() => {
    if (!bill.billDiscount) ref.current?.querySelector('input')?.focus()
  }, [])
  return (
    <div
      onKeyDown={(event) => {
        if (
          event.key !== 'Enter' ||
          !(event.target instanceof HTMLInputElement)
        )
          return
        event.preventDefault()
        onDone()
      }}
      ref={ref}
    >
      <AmountField
        id="counter-bill-discount"
        label="Bill discount"
        mode={bill.billDiscountMode}
        onModeChange={(billDiscountMode) => onChange({ billDiscountMode })}
        onValueChange={(value) => onChange({ billDiscount: value })}
        value={bill.billDiscount}
      />
      {error ? <p className="mt-1 text-xs text-destructive">{error}</p> : null}
    </div>
  )
}

function CounterSettingsMenu({
  settings,
  onChange,
  chargesGst,
}: {
  settings: CounterSettings
  onChange: (settings: CounterSettings) => void
  chargesGst: boolean
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          aria-label="Counter settings"
          size="icon-lg"
          type="button"
          variant="ghost"
        >
          <Settings2Icon />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-72 flex-col gap-4">
        {chargesGst ? (
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="counter-inclusive">Rates include GST</Label>
            <Switch
              checked={settings.taxMode === 'inclusive'}
              id="counter-inclusive"
              onCheckedChange={(checked) =>
                onChange({
                  ...settings,
                  taxMode: checked ? 'inclusive' : 'exclusive',
                })
              }
            />
          </div>
        ) : null}
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="counter-round">Round off to a rupee</Label>
          <Switch
            checked={settings.roundOff}
            id="counter-round"
            onCheckedChange={(roundOff) => onChange({ ...settings, roundOff })}
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-medium">Receipt paper</span>
          <ToggleGroup
            aria-label="Receipt paper"
            onValueChange={(value) => {
              if (value === '80' || value === '58') {
                onChange({ ...settings, receiptWidth: value })
              }
            }}
            spacing={0}
            type="single"
            value={settings.receiptWidth}
            variant="outline"
          >
            <ToggleGroupItem value="80">80 mm</ToggleGroupItem>
            <ToggleGroupItem value="58">58 mm</ToggleGroupItem>
          </ToggleGroup>
        </div>
      </PopoverContent>
    </Popover>
  )
}
