import * as React from 'react'
import Decimal from 'decimal.js'
import { isValidImei, phonesForImei } from '#/features/inventory/imei.ts'
import { HandsetDialog } from '#/features/inventory/components/handset-dialog.tsx'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { ChevronDownIcon, PlusIcon, ScanBarcodeIcon } from 'lucide-react'
import { toast } from 'sonner'

import { trackEvent } from '#/features/analytics/events.ts'
import { Badge } from '#/components/ui/badge.tsx'
import { Checkbox } from '#/components/ui/checkbox.tsx'
import { Button } from '#/components/ui/button.tsx'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#/components/ui/collapsible.tsx'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '#/components/ui/command.tsx'
import {
  FieldError,
  FormField,
  focusFirstInvalid,
} from '#/components/form-field.tsx'
import { DatePicker } from '#/components/ui/date-picker.tsx'
import { Input } from '#/components/ui/input.tsx'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#/components/ui/input-group.tsx'
import { Label } from '#/components/ui/label.tsx'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select.tsx'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group.tsx'
import { Textarea } from '#/components/ui/textarea.tsx'
import { WorkspacePage } from '#/features/app-shell/components/workspace-page.tsx'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import {
  indianStates,
  supplyStates,
  purchaseSeriesOptions,
  salesSeriesOptions,
  uqcForUnit,
} from '#/features/app-shell/data/india-masters.ts'
import { isExportSupply } from '#/features/gst/export-supply.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { DraftsButton } from '#/features/drafts/components/drafts-button.tsx'
import { useVoucherDraft } from '#/features/drafts/components/use-voucher-draft.ts'
import { SalespersonField } from '#/features/sales/components/salesperson-field.tsx'
import { WithholdingField } from '#/features/tax-withholding/components/withholding-field.tsx'
import {
  computeWithholding,
  hasWithholding,
  withholdingRateProblem,
} from '#/features/tax-withholding/withholding.ts'
import {
  creditDayChoices,
  creditDaysBetween,
  lineDiscountPercent,
  savedLineDiscount,
  addScannedItem,
  lineAwaitingImei,
  computeVoucherLine,
  computeVoucherTotals,
  createEmptyVoucherLines,
  dueDateFromTerms,
  emptyVoucherLine,
  isValidStateCode,
  partyStateForRegion,
  partySupplyDefaults,
  resolvePlaceOfSupply,
  formatTotalQuantity,
  resolveBillDiscount,
  resolveRoundOff,
  spreadBillDiscount,
  resolveStateCode,
} from '#/features/accounting/voucher-math.ts'
import type {
  BillDiscountMode,
  RoundOffMode,
  SupplyRegion,
  TaxMode,
  VoucherLineDraft,
} from '#/features/accounting/voucher-math.ts'
import { VoucherLinesGrid } from '#/features/accounting/components/voucher-lines-grid.tsx'
import {
  BillPartyDetailsFields,
  VoucherPartyField,
} from '#/features/accounting/components/voucher-party-field.tsx'
import { BillProfit } from '#/features/accounting/components/bill-profit.tsx'
import { VoucherTotals } from '#/features/accounting/components/voucher-totals.tsx'
import type { TotalRow } from '#/features/accounting/components/voucher-totals.tsx'
import {
  checkVoucher,
  hasVoucherProblems,
  stockForLines,
} from '#/features/accounting/voucher-check.ts'
import { useLeaveGuard } from '#/components/use-leave-guard.tsx'
import { useRefreshVouchers } from '#/features/documents/components/use-refresh-vouchers.ts'
import { AmountField } from '#/features/accounting/components/amount-field.tsx'
import { isValidAmount } from '#/lib/amount-schema.ts'
import { toastActionError } from '#/features/app-shell/form-error.ts'
import { useBillFile } from '#/features/documents/components/use-bill-file.ts'
import { formatMediumDate, localCalendarDate } from '#/lib/calendar-date.ts'
import { cn } from '#/lib/utils.ts'
import {
  useItemsList,
  usePartiesList,
} from '#/features/masters/use-master-data.ts'
import { VoucherPreviewSheet } from '#/features/documents/components/voucher-preview-sheet.tsx'
import { useProductUpdatesPrompt } from '#/features/product-updates/use-product-updates-prompt.ts'
import type { VoucherPreviewTarget } from '#/features/documents/components/voucher-preview-sheet.tsx'
import { CreateItemDialog } from '#/features/inventory/components/create-item-dialog.tsx'
import {
  repriceForBuyer,
  repriceLines,
  resolveSalePrice,
} from '#/features/inventory/sale-price.ts'
import {
  baseQuantity,
  convertLineRates,
} from '#/features/inventory/unit-conversion.ts'
import { useCompanySettings } from '#/features/settings/use-company-settings.ts'
import { findItemByBarcode } from '#/features/inventory/barcode.ts'
import { CreatePartyDialog } from '#/features/parties/components/create-party-dialog.tsx'
import { useRecentParties } from '#/features/parties/components/recent-party-chips.tsx'
import { useTRPC } from '#/integrations/trpc/react.ts'
import {
  appendItemLines,
  duplicateLine,
  insertLineAbove,
  moveLine,
} from '#/features/accounting/line-rows.ts'
import { AddItemsDialog } from '#/features/accounting/components/add-items-dialog.tsx'
import type { PickedItem } from '#/features/accounting/components/add-items-dialog.tsx'
import { PaymentReceived } from '#/features/sales/components/payment-received.tsx'
import {
  newPaymentDraft,
  paymentDraftInputs,
  paymentDraftsFrom,
  settlePaymentDrafts,
} from '#/features/sales/sale-payments.ts'
import type { ItemRecord } from '#/features/inventory/item-service.ts'
import type { PartyRecord } from '#/features/parties/party-service.ts'
import type { BillPartyDetails } from '#/features/gst/tax-invoice-compliance.ts'

type SalesVoucherProps = {
  mode: 'sales' | 'purchase'
  sourceDocumentId?: string
  /** A sales invoice to cancel and reissue with the changes made here. */
  editInvoiceId?: string
  /** A purchase bill to replace with the changes made here. */
  editBillId?: string
  /** A sale or purchase whose party and lines a new bill starts from. */
  copyId?: string
  /** A saved draft to finish. */
  draftId?: string
  /** Starts the form with this party chosen. */
  initialPartyId?: string
  sourceGrnId?: string
  gstr2bPrefill?: {
    supplierGstin?: string
    supplierBillNumber?: string
    billDate?: string
    taxableAmount?: string
  }
}

/** Focuses a voucher field by its data-voucher-cell id; false if not on screen. */
function focusVoucherCell(cellId: string): boolean {
  const cell = document.querySelector<HTMLElement>(
    `[data-voucher-cell="${cellId}"]`,
  )
  if (!cell) return false
  cell.focus()
  if (cell instanceof HTMLInputElement) cell.select()
  return document.activeElement === cell
}

function countFilled(...values: Array<string | undefined | null>) {
  return values.filter((value) => value?.trim()).length
}

const CollapsibleSectionTrigger = React.forwardRef<
  HTMLButtonElement,
  React.ComponentProps<typeof Button> & {
    title: string
    filledCount?: number
  }
>(function CollapsibleSectionTrigger(
  { title, filledCount, className, ...props },
  ref,
) {
  return (
    <Button
      className={cn('-ml-2 h-8 gap-2 px-2 font-medium', className)}
      ref={ref}
      type="button"
      variant="ghost"
      {...props}
    >
      {title}
      {filledCount ? (
        <Badge className="font-normal" variant="secondary">
          {filledCount}
        </Badge>
      ) : null}
      <ChevronDownIcon className="ml-auto shrink-0 transition-transform duration-200 group-data-[state=open]/collapsible:rotate-180" />
    </Button>
  )
})

/** Stock each item can be sold from; an edited sale gives its own back. */
function sellableStock(
  items: Array<ItemRecord>,
  balances: Array<{ itemId: string; quantity: string }>,
  replacedLines: Array<{ itemId: string; quantity: string }> | undefined,
) {
  const stock = new Map(
    items
      .filter((item) => item.tracksInventory)
      .map((item) => [item.id, new Decimal(0)]),
  )
  for (const { itemId, quantity } of [...balances, ...(replacedLines ?? [])]) {
    const known = stock.get(itemId)
    if (known) stock.set(itemId, known.plus(quantity))
  }
  return new Map([...stock].map(([id, left]) => [id, left.toString()]))
}

function isComposition(party: PartyRecord | null | undefined) {
  return party?.gstType === 'composition'
}

function purchaseGstRate(
  item: ItemRecord,
  supplier: PartyRecord | null | undefined,
) {
  return isComposition(supplier) ? '0.00' : item.gstRate
}

const NEW_SERIES = '__new__'

export function VoucherEntryPage(props: SalesVoucherProps) {
  // "Create another" links back to this same route, so React would keep the
  // saved voucher in state; a new key mounts a blank form instead.
  const [formKey, setFormKey] = React.useState(0)
  return (
    <VoucherEntryForm
      key={formKey}
      {...props}
      onCreateAnother={() => setFormKey((key) => key + 1)}
    />
  )
}

function VoucherEntryForm({
  mode,
  sourceDocumentId,
  editInvoiceId,
  editBillId,
  copyId,
  draftId,
  initialPartyId,
  sourceGrnId,
  gstr2bPrefill,
  onCreateAnother,
}: SalesVoucherProps & { onCreateAnother: () => void }) {
  const isSales = mode === 'sales'
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const {
    companyId,
    company,
    activeFinancialYearId,
    ledgerBySystemKey,
    godowns,
    isReady,
  } = useWorkspace()
  const settings = useCompanySettings()
  const godownNames = godowns.map((entry) => entry.name)

  const partiesQuery = usePartiesList()
  const itemsQuery = useItemsList()

  const postSales = useMutation(trpc.sales.postInvoice.mutationOptions())
  const askForProductUpdates = useProductUpdatesPrompt()
  const postPurchase = useMutation(trpc.purchases.postBill.mutationOptions())
  const markDocumentConverted = useMutation(
    trpc.salesDocuments.markConverted.mutationOptions(),
  )
  const markGrnConverted = useMutation(
    trpc.purchaseGrns.markConverted.mutationOptions(),
  )
  const billFile = useBillFile()

  const saving =
    postSales.isPending ||
    postPurchase.isPending ||
    markDocumentConverted.isPending ||
    markGrnConverted.isPending ||
    billFile.isPending

  const parties = partiesQuery.data.filter((party) =>
    isSales
      ? party.partyType === 'customer' || party.partyType === 'both'
      : party.partyType === 'supplier' || party.partyType === 'both',
  )
  const items = itemsQuery.data
  const tracksImei = (itemId: string) =>
    Boolean(items.find((item) => item.id === itemId)?.tracksImei)
  const tracksBatch = (itemId: string) =>
    Boolean(items.find((item) => item.id === itemId)?.tracksBatch)
  const batchesQuery = useQuery({
    ...trpc.inventory.batches.queryOptions({ companyId: companyId ?? '' }),
    enabled: Boolean(companyId) && items.some((item) => item.tracksBatch),
    staleTime: 0,
  })
  const handsetsQuery = useQuery({
    ...trpc.inventory.listHandsets.queryOptions({
      companyId: companyId ?? '',
    }),
    enabled: Boolean(companyId) && items.some((item) => item.tracksImei),
    // Another counter may have bought or sold one since the last bill.
    staleTime: 0,
  })
  // The handsets of a bill being edited are entered afresh with it.
  const handsets = (handsetsQuery.data ?? []).filter(
    (unit) => !editBillId || unit.purchaseBillId !== editBillId,
  )

  // Until one is chosen, the prefix set for the company applies.
  const [chosenSeries, setSeries] = React.useState<string | null>(null)
  const series =
    chosenSeries ??
    (isSales ? settings.prefixes.sales : purchaseSeriesOptions[0])
  const [customInvoiceNumber, setCustomInvoiceNumber] = React.useState('')
  const [addingSeries, setAddingSeries] = React.useState(false)
  const [seriesDraft, setSeriesDraft] = React.useState('')
  const effectiveSeries = addingSeries ? seriesDraft.trim() : series
  const [voucherDate, setVoucherDate] = React.useState(localCalendarDate())
  const [region, setRegion] = React.useState<SupplyRegion>(
    isSales ? 'local' : 'central',
  )
  const [taxMode, setTaxMode] = React.useState<TaxMode>('exclusive')
  const [reverseCharge, setReverseCharge] = React.useState(false)
  const billIsReverseCharge = !isSales && reverseCharge
  const [partyId, setPartyId] = React.useState('')
  const [placeOfSupply, setPlaceOfSupply] = React.useState(
    company?.stateCode ?? '',
  )
  const [godown, setGodown] = React.useState<string>(godownNames[0] ?? '')
  const [salesperson, setSalesperson] = React.useState('')
  /** The TCS percent on a sale, the TDS percent on a purchase. */
  const [taxRate, setTaxRate] = React.useState('')
  const [paymentMode, setPaymentMode] = React.useState<'credit' | 'cash'>(
    'credit',
  )
  const [payments, setPayments] = React.useState(() => [
    newPaymentDraft('cash', ''),
  ])
  // A purchase can be part paid as it is saved; a cash sale is paid in full.
  const takesPayment = !isSales || paymentMode === 'credit'
  const [supplierBillNo, setSupplierBillNo] = React.useState('')
  /** Undefined follows the party's own terms; null means a date was picked. */
  const [chosenDays, setChosenDays] = React.useState<number | null>()
  const [pickedDueDate, setPickedDueDate] = React.useState('')
  /** Phone and addresses for this bill, where they differ from the party's. */
  const [partyDetails, setPartyDetails] = React.useState<BillPartyDetails>({})
  const [detailsOpen, setDetailsOpen] = React.useState(false)
  const [billTerms, setBillTerms] = React.useState('')
  const [poReference, setPoReference] = React.useState('')
  const [transportMode, setTransportMode] = React.useState('')
  const [vehicleNo, setVehicleNo] = React.useState('')
  const [lrNumber, setLrNumber] = React.useState('')
  const [challanRef, setChallanRef] = React.useState('')
  const [narration, setNarration] = React.useState('')
  const [freight, setFreight] = React.useState('0.00')
  const [packing, setPacking] = React.useState('0.00')
  const [roundOffInput, setRoundOffInput] = React.useState('0.00')
  const [chosenRoundOff, setRoundOffMode] = React.useState<RoundOffMode | null>(
    null,
  )
  const roundOffMode =
    chosenRoundOff ?? (settings.roundOffTotals ? 'nearest' : 'manual')
  const [billDiscountInput, setBillDiscountInput] = React.useState('0.00')
  const [discountBeforeGst, setDiscountBeforeGst] = React.useState(false)
  const [billDiscountMode, setBillDiscountMode] =
    React.useState<BillDiscountMode>('amount')
  const [lines, setLines] = React.useState<Array<VoucherLineDraft>>(() =>
    createEmptyVoucherLines(1, godownNames[0] ?? ''),
  )
  const [priceListRates, setPriceListRates] = React.useState<
    Record<string, string>
  >({})
  const [prefillApplied, setPrefillApplied] = React.useState(false)
  const [previewTarget, setPreviewTarget] =
    React.useState<VoucherPreviewTarget | null>(null)
  const [previewOpen, setPreviewOpen] = React.useState(false)
  const [partyCreateOpen, setPartyCreateOpen] = React.useState(false)
  const [itemCreateOpen, setItemCreateOpen] = React.useState(false)
  const [scanCode, setScanCode] = React.useState('')
  const [handsetEntry, setHandsetEntry] = React.useState<{
    lineKey: string
    scanned?: string
  } | null>(null)
  // A scanned IMEI that could be more than one phone.
  const [phoneChoice, setPhoneChoice] = React.useState<{
    number: string
    itemIds: Array<string>
  } | null>(null)
  const [itemCreateLineKey, setItemCreateLineKey] = React.useState<
    string | null
  >(null)
  const formRef = React.useRef<HTMLFormElement>(null)
  const saveAndNewRef = React.useRef<HTMLButtonElement>(null)
  const billNumberRef = React.useRef<HTMLInputElement>(null)
  const isEditing = Boolean(editInvoiceId ?? editBillId)
  // Fields are checked on the first save, then as they change.
  const [tried, setTried] = React.useState(false)
  const [optionsOpen, setOptionsOpen] = React.useState(false)
  const [chargesOpen, setChargesOpen] = React.useState(false)
  const navigate = useNavigate()
  const refreshVouchers = useRefreshVouchers()
  const activeRowIndexRef = React.useRef(0)
  // A new voucher opens with the cursor in the party field, as in Tally.
  const focusedOnOpenRef = React.useRef(false)
  const touchedRef = React.useRef(false)
  React.useEffect(() => {
    if (focusedOnOpenRef.current) return
    // Never pull the cursor out of a field the user is already typing in.
    if (document.activeElement?.matches('input, textarea, [contenteditable]')) {
      focusedOnOpenRef.current = true
      return
    }
    focusedOnOpenRef.current = focusVoucherCell('party')
  })
  // Once the user touches the form, stop trying to auto-focus the party
  // field. Otherwise a retry on a later re-render moves focus out of an open
  // date picker, select or lookup, which dismisses it, so the picker seemed
  // to need a second click. React focus and pointer events bubble through
  // portals, so this also covers picker content rendered outside the form.
  function stopAutoFocus() {
    focusedOnOpenRef.current = true
  }
  const companyState = resolveStateCode(company?.stateCode)
  const party = parties.find((item) => item.id === partyId)
  const partyDays = settings.useDueDates ? (party?.paymentTermsDays ?? 0) : 0
  const creditDays = chosenDays === undefined ? partyDays : chosenDays
  const dueDate =
    isSales && paymentMode === 'cash'
      ? voucherDate
      : creditDays === null
        ? pickedDueDate
        : dueDateFromTerms(voucherDate, creditDays)
  const { recentIds, rememberParty } = useRecentParties(
    companyId ?? undefined,
    isSales ? 'customer' : 'supplier',
  )

  function syncPlaceOfSupplyForParty(
    partyStateCode: string,
    nextRegion?: SupplyRegion,
  ) {
    const activeRegion = nextRegion ?? region
    setPlaceOfSupply(
      resolvePlaceOfSupply({
        region: activeRegion,
        selectedPlaceOfSupply: '',
        partyStateCode,
        companyStateCode: companyState,
      }),
    )
  }

  function applyPartySupply(partyStateCode: string) {
    const defaults = partySupplyDefaults(partyStateCode, companyState)
    setRegion(defaults.region)
    setPlaceOfSupply(defaults.placeOfSupply)
  }

  function handleRegionChange(nextRegion: SupplyRegion) {
    setRegion(nextRegion)
    syncPlaceOfSupplyForParty(party?.stateCode ?? '', nextRegion)
  }

  function reportSaveError(error: unknown, fallback = 'Save failed') {
    if (typeof error === 'string') {
      toast.error(error)
      return
    }
    toastActionError(error, fallback)
  }

  React.useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'F2') {
        const target = event.target as HTMLElement | null
        if (target?.closest('[data-master-lookup]')) return
        if (document.querySelector('[role="dialog"][data-state="open"]')) return
        event.preventDefault()
        formRef.current?.requestSubmit(
          event.shiftKey ? saveAndNewRef.current : null,
        )
        return
      }
      if (event.key === 'F9') {
        const target = event.target as HTMLElement | null
        if (!target?.closest('[data-voucher-grid]')) return
        event.preventDefault()
        const lineKey = lines[activeRowIndexRef.current]?.key
        if (lineKey) {
          setLines((current) => {
            const next = current.filter((line) => line.key !== lineKey)
            return next.length === 0
              ? createEmptyVoucherLines(1, godown)
              : ensureTrailingEmptyRows(next)
          })
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [lines])

  React.useEffect(() => {
    if (!isValidStateCode(placeOfSupply)) {
      syncPlaceOfSupplyForParty(party?.stateCode ?? '')
    }
  }, [companyState, party?.stateCode, region])

  React.useEffect(() => {
    if (godowns.length > 0 && !godowns.some((entry) => entry.name === godown)) {
      setGodown(godowns[0].name)
    }
  }, [godowns, godown])

  const activePriceListId = party?.priceListId ?? null

  const salesDraftQuery = useQuery({
    ...trpc.salesDocuments.buildInvoiceDraft.queryOptions(
      companyId && isReady
        ? {
            companyId,
            documentId:
              sourceDocumentId ?? '00000000-0000-4000-8000-000000000000',
          }
        : skipToken,
    ),
    enabled: isSales && Boolean(sourceDocumentId) && !prefillApplied,
  })

  const seriesQuery = useQuery({
    ...trpc.sales.listSeries.queryOptions(
      companyId ? { companyId } : skipToken,
    ),
    enabled: isSales,
  })
  const salesSeriesChoices = [
    ...new Set([
      settings.prefixes.sales,
      ...(seriesQuery.data ?? salesSeriesOptions),
    ]),
  ]

  const loadedId = editInvoiceId ?? editBillId ?? copyId
  const editQuery = useQuery({
    ...trpc.sales.getById.queryOptions(
      companyId && isSales && loadedId
        ? { companyId, id: loadedId }
        : skipToken,
    ),
    enabled: isSales && Boolean(loadedId) && !prefillApplied,
  })
  const editBillQuery = useQuery({
    ...trpc.purchases.getById.queryOptions(
      companyId && !isSales && loadedId
        ? { companyId, id: loadedId }
        : skipToken,
    ),
    enabled: !isSales && Boolean(loadedId),
  })
  const loadedInvoice = editQuery.data
  const loadedBill = editBillQuery.data

  React.useEffect(() => {
    const replaced = loadedInvoice ?? loadedBill
    if (prefillApplied || !replaced || items.length === 0) return

    const itemById = new Map(items.map((item) => [item.id, item]))
    const exported =
      'customerId' in replaced && isExportSupply(replaced.placeOfSupply)

    if ('customerId' in replaced) {
      const invoiceSeries = salesSeriesChoices.find((entry) =>
        replaced.invoiceNumber.startsWith(`${entry}-`),
      )
      if (invoiceSeries) setSeries(invoiceSeries)
      setPartyId(replaced.customerId)
      if (!copyId) setVoucherDate(replaced.invoiceDate)
      setPaymentMode(replaced.paymentMode)
      setPayments(paymentDraftsFrom(replaced.payments))
    } else {
      setPartyId(replaced.supplierId)
      if (!copyId) {
        setVoucherDate(replaced.billDate)
        setSupplierBillNo(replaced.supplierBillNumber)
      }
      setReverseCharge(replaced.reverseCharge)
    }
    setRegion(replaced.placeOfSupply === companyState ? 'local' : 'central')
    setPlaceOfSupply(replaced.placeOfSupply)
    setTaxMode(replaced.taxMode)
    if (!copyId) {
      const billDate =
        'customerId' in replaced ? replaced.invoiceDate : replaced.billDate
      const days = creditDaysBetween(billDate, replaced.dueDate)
      const offered = days !== null && creditDayChoices().includes(days)
      setChosenDays(offered ? days : null)
      setPickedDueDate(replaced.dueDate)
    }
    const savedRate =
      'customerId' in replaced ? replaced.tcsRate : replaced.tdsRate
    setTaxRate(hasWithholding(savedRate) ? (savedRate ?? '') : '')
    if ('customerId' in replaced) {
      setSalesperson(replaced.salesperson ?? '')
      setBillTerms(replaced.terms ?? '')
      if (!copyId) {
        setPartyDetails({
          partyPhone: replaced.partyPhoneSnapshot,
          billingAddress: replaced.partyBillingAddressSnapshot,
          shippingAddress: replaced.partyShippingAddressSnapshot,
        })
      }
    }
    setPoReference(replaced.poReference)
    setTransportMode(replaced.transportMode)
    setVehicleNo(replaced.vehicleNo)
    setLrNumber(replaced.lrNumber)
    setChallanRef(replaced.challanRef)
    setNarration(replaced.narration)
    setFreight(replaced.freight)
    setPacking(replaced.packing)
    setRoundOffMode('manual')
    setRoundOffInput(replaced.roundOff)
    setBillDiscountMode('amount')
    setBillDiscountInput(replaced.billDiscount)
    if (replaced.godownName) setGodown(replaced.godownName)
    setLines([
      ...replaced.lines.map((line) => {
        const item = itemById.get(line.itemId)
        return {
          key: crypto.randomUUID(),
          itemId: line.itemId,
          itemName: line.description,
          hsnCode: item?.hsnCode ?? '',
          // An export stored 0%; keep the item's own rate in case the
          // customer is changed to one in India.
          gstRate: exported ? (item?.gstRate ?? line.gstRate) : line.gstRate,
          unit: line.unit,
          unitFactor: line.unitFactor,
          uqc: uqcForUnit(line.unit),
          quantity: line.quantity,
          rate: line.rate,
          ...savedLineDiscount(line),
          note: line.note ?? '',
          freeQuantity: line.freeQuantity ?? '0',
          godownName: line.godownName ?? godown,
          // A handset is sold once, so a copy starts without its numbers.
          imeis: copyId ? [] : (line.imeis ?? []),
          // A copy is a new sale or purchase, so its batch is chosen afresh.
          batchNo: copyId ? '' : (line.batchNo ?? ''),
          expiryDate: copyId ? '' : (line.expiryDate ?? ''),
        }
      }),
      emptyVoucherLine(godown),
    ])
    setPrefillApplied(true)
  }, [loadedInvoice, loadedBill, items, companyState, godown, prefillApplied])

  const grnDraftQuery = useQuery({
    ...trpc.purchaseGrns.buildBillDraft.queryOptions(
      companyId && isReady
        ? {
            companyId,
            grnId: sourceGrnId ?? '00000000-0000-4000-8000-000000000000',
          }
        : skipToken,
    ),
    enabled: !isSales && Boolean(sourceGrnId) && !prefillApplied,
  })

  const repriceOnListRef = React.useRef(false)
  const priceListItemsQuery = useQuery({
    ...trpc.inventory.listPriceListItems.queryOptions(
      companyId && isReady
        ? {
            companyId,
            priceListId:
              activePriceListId ?? '00000000-0000-4000-8000-000000000000',
          }
        : skipToken,
    ),
    enabled: Boolean(activePriceListId),
  })

  React.useEffect(() => {
    if (!priceListItemsQuery.data) {
      setPriceListRates({})
      return
    }

    const nextRates: Record<string, string> = {}
    for (const entry of priceListItemsQuery.data) {
      nextRates[entry.itemId] = entry.rate
    }
    setPriceListRates(nextRates)
    // A list that arrives after its customer was chosen still applies.
    if (!repriceOnListRef.current) return
    repriceOnListRef.current = false
    setLines((current) =>
      repriceLines(
        current,
        current,
        (id) => items.find((item) => item.id === id),
        (id) => ({ ...salePriceContext(id), listRate: undefined }),
        (id) => ({ ...salePriceContext(id), listRate: nextRates[id] }),
      ),
    )
  }, [priceListItemsQuery.data])

  React.useEffect(() => {
    if (
      prefillApplied ||
      isSales ||
      !gstr2bPrefill ||
      sourceGrnId ||
      parties.length === 0
    ) {
      return
    }

    if (gstr2bPrefill.supplierBillNumber) {
      setSupplierBillNo(gstr2bPrefill.supplierBillNumber)
    }
    if (gstr2bPrefill.billDate) {
      setVoucherDate(gstr2bPrefill.billDate)
    }
    if (gstr2bPrefill.supplierGstin) {
      const normalizedGstin = gstr2bPrefill.supplierGstin.trim().toUpperCase()
      const match = parties.find(
        (entry) => entry.gstin?.trim().toUpperCase() === normalizedGstin,
      )
      if (match) {
        setPartyId(match.id)
      }
    }
    setPrefillApplied(true)
  }, [gstr2bPrefill, isSales, parties, prefillApplied, sourceGrnId])

  React.useEffect(() => {
    if (prefillApplied) return

    const draft = isSales ? salesDraftQuery.data : grnDraftQuery.data
    if (!draft) return

    if (isSales && 'customerId' in draft) {
      setPartyId(draft.customerId)
      setNarration(draft.narration)
      setLines(
        draft.lines.map((line) => ({
          key: crypto.randomUUID(),
          itemId: line.itemId,
          itemName: line.itemName,
          hsnCode: line.hsnCode,
          gstRate: line.gstRate,
          unit: line.unit,
          uqc: uqcForUnit(line.unit),
          quantity: line.quantity,
          rate: line.rate,
          discountPercent: line.discountPercent,
          note: line.note,
          godownName: godown,
        })),
      )
      setPrefillApplied(true)
      return
    }

    if (!isSales && 'supplierId' in draft) {
      setPartyId(draft.supplierId)
      setVoucherDate(draft.grnDate)
      setNarration(draft.narration)
      if (draft.godownName) {
        setGodown(draft.godownName)
      }
      setLines(
        draft.lines.map((line) => ({
          key: crypto.randomUUID(),
          itemId: line.itemId,
          itemName: line.itemName,
          hsnCode: line.hsnCode,
          gstRate: line.gstRate,
          unit: line.unit,
          uqc: uqcForUnit(line.unit),
          quantity: line.quantity,
          rate: line.rate,
          discountPercent: '0',
          batchNo: line.batchNo,
          expiryDate: line.expiryDate,
          godownName: draft.godownName ?? godown,
        })),
      )
      setPrefillApplied(true)
    }
  }, [
    grnDraftQuery.data,
    godown,
    isSales,
    prefillApplied,
    salesDraftQuery.data,
  ])

  const chargesGst = !isSales || !company || Boolean(company.gstin?.trim())
  // Exports are billed without GST (under bond or LUT).
  const isExport =
    isSales && region === 'central' && isExportSupply(placeOfSupply)
  const showsGst = chargesGst && !isExport
  const fullLines = lines.map((line) => computeLine(line))
  const fullTotals = computeVoucherTotals(
    fullLines,
    { freight: '0', packing: '0', roundOff: '0' },
    { reverseCharge: billIsReverseCharge },
  )
  const beforeGst = !isSales && discountBeforeGst
  const billDiscount = resolveBillDiscount(
    billDiscountMode,
    billDiscountInput,
    beforeGst ? fullTotals.taxableAmount : fullTotals.grandTotal,
  )
  const discountShares = spreadBillDiscount(
    fullLines.map((line) => line.taxableAmount),
    beforeGst ? billDiscount : '0',
  )
  const computedLines = lines.map((line, index) =>
    computeLine(line, discountShares[index]),
  )
  const roundOff = resolveRoundOff(
    roundOffMode,
    roundOffInput,
    computeVoucherTotals(
      computedLines,
      {
        freight,
        packing,
        roundOff: '0',
        billDiscount: beforeGst ? '0' : billDiscount,
      },
      { reverseCharge: billIsReverseCharge },
    ).grandTotal,
  )
  const totals = computeVoucherTotals(
    computedLines,
    {
      freight,
      packing,
      roundOff,
      billDiscount: beforeGst ? '0' : billDiscount,
    },
    { reverseCharge: billIsReverseCharge },
  )

  // TDS is on the value before GST, TCS on the bill with it.
  const withholding = withholdingRateProblem(taxRate)
    ? { amount: '0.00' }
    : computeWithholding(
        isSales
          ? totals.grandTotal
          : new Decimal(totals.grandTotal).minus(
              billIsReverseCharge ? 0 : totals.totalGstAmount,
            ),
        taxRate,
      )
  const showsTaxRate = settings.useTdsTcs || taxRate !== ''
  /** What is to be received or paid. */
  const payable = (
    isSales
      ? new Decimal(totals.grandTotal).plus(withholding.amount)
      : new Decimal(totals.grandTotal).minus(withholding.amount)
  ).toFixed(2)

  const supplyState = resolvePlaceOfSupply({
    region,
    selectedPlaceOfSupply: placeOfSupply,
    partyStateCode: party?.stateCode ?? '',
    companyStateCode: companyState,
  })
  const gstPartyState = partyStateForRegion(region, supplyState, companyState)
  const found = checkVoucher({
    isSales,
    partyId: party?.id ?? '',
    supplierBillNumber: supplierBillNo,
    charges: { freight, packing, roundOff, billDiscountInput },
    placeOfSupplyProblem:
      !party || !isValidStateCode(companyState)
        ? undefined
        : !isValidStateCode(supplyState)
          ? 'Select the state the goods go to.'
          : !isValidStateCode(gstPartyState)
            ? region === 'central'
              ? 'IGST needs a state other than yours.'
              : `Add the state of this ${isSales ? 'customer' : 'supplier'}.`
            : undefined,
    lines,
    tracksImei,
  })
  const problems = tried ? found : undefined

  const stockQuery = useQuery({
    ...trpc.inventory.listStockBalances.queryOptions(
      companyId && isReady && isSales ? { companyId } : skipToken,
    ),
    // Another counter may have sold some since the last bill.
    staleTime: 0,
  })
  const stock = stockQuery.data
    ? stockForLines(
        lines,
        sellableStock(
          items,
          stockQuery.data,
          editInvoiceId
            ? loadedInvoice?.lines.map((line) => ({
                itemId: line.itemId,
                quantity: baseQuantity(line),
              }))
            : undefined,
        ),
      )
    : {}

  const gstRowSuffix = billIsReverseCharge ? ' (reverse charge)' : ''
  const totalRows: Array<TotalRow> = [
    ...(beforeGst && Number(billDiscount) > 0
      ? [
          { label: 'Subtotal', amount: fullTotals.taxableAmount },
          { label: 'Discount before GST', amount: billDiscount, less: true },
        ]
      : []),
    {
      label: showsGst ? 'Amount before GST' : 'Subtotal',
      amount: totals.taxableAmount,
    },
    ...(!showsGst
      ? []
      : region === 'local'
        ? [
            { label: `CGST${gstRowSuffix}`, amount: totals.cgstAmount },
            { label: `SGST${gstRowSuffix}`, amount: totals.sgstAmount },
          ]
        : [{ label: `IGST${gstRowSuffix}`, amount: totals.igstAmount }]),
    { label: 'Freight', amount: freight },
    { label: 'Packing', amount: packing },
    { label: 'Discount', amount: totals.billDiscountAmount, less: true },
  ].filter(
    (row) =>
      !['Freight', 'Packing', 'Discount'].includes(row.label) ||
      Number(row.amount),
  )

  // What the user has typed, to know whether leaving would lose anything.
  const typed = JSON.stringify([
    partyId,
    supplierBillNo,
    customInvoiceNumber,
    narration,
    billTerms,
    partyDetails,
    chosenDays,
    pickedDueDate,
    freight,
    packing,
    billDiscountInput,
    salesperson,
    taxRate,
    lines
      .filter((line) => line.itemId)
      .map((line) => [
        line.itemId,
        line.unit,
        line.quantity,
        line.rate,
        line.discountPercent,
        line.discountMode,
        line.note,
        line.freeQuantity,
        line.imeis?.length ?? 0,
      ]),
  ])
  const [untouched, setUntouched] = React.useState(typed)
  React.useEffect(() => {
    // Until the first click or key, changes come from filling the form in.
    if (!touchedRef.current) setUntouched(typed)
  }, [typed])
  const guard = useLeaveGuard(previewTarget === null && typed !== untouched)

  // A bill made from an order or goods receipt keeps its link to it, which a
  // draft would lose.
  const canDraft = !isEditing && !sourceDocumentId && !sourceGrnId
  const draft = useVoucherDraft({
    kind: mode,
    draftId: canDraft ? draftId : undefined,
    fields: {
      series: [chosenSeries, setSeries],
      addingSeries: [addingSeries, setAddingSeries],
      seriesDraft: [seriesDraft, setSeriesDraft],
      customInvoiceNumber: [customInvoiceNumber, setCustomInvoiceNumber],
      voucherDate: [voucherDate, setVoucherDate],
      region: [region, setRegion],
      taxMode: [taxMode, setTaxMode],
      reverseCharge: [reverseCharge, setReverseCharge],
      partyId: [partyId, setPartyId],
      placeOfSupply: [placeOfSupply, setPlaceOfSupply],
      godown: [godown, setGodown],
      paymentMode: [paymentMode, setPaymentMode],
      payments: [payments, setPayments],
      supplierBillNo: [supplierBillNo, setSupplierBillNo],
      chosenDays: [chosenDays, setChosenDays],
      pickedDueDate: [pickedDueDate, setPickedDueDate],
      partyDetails: [partyDetails, setPartyDetails],
      billTerms: [billTerms, setBillTerms],
      poReference: [poReference, setPoReference],
      transportMode: [transportMode, setTransportMode],
      vehicleNo: [vehicleNo, setVehicleNo],
      lrNumber: [lrNumber, setLrNumber],
      challanRef: [challanRef, setChallanRef],
      narration: [narration, setNarration],
      freight: [freight, setFreight],
      packing: [packing, setPacking],
      roundOffInput: [roundOffInput, setRoundOffInput],
      roundOffMode: [chosenRoundOff, setRoundOffMode],
      billDiscountInput: [billDiscountInput, setBillDiscountInput],
      discountBeforeGst: [discountBeforeGst, setDiscountBeforeGst],
      billDiscountMode: [billDiscountMode, setBillDiscountMode],
      lines: [lines, setLines],
      salesperson: [salesperson, setSalesperson],
      taxRate: [taxRate, setTaxRate],
    },
  })

  async function saveDraft() {
    if (!(await draft.save(party?.name ?? '', payable))) return
    // A draft holds no file, so leaving with one chosen must still ask.
    if (billFile.file) {
      toast.warning('The attached file is not kept in a draft')
    } else {
      setUntouched(typed)
    }
  }

  /** After a save: a clean form, or the list when a bill was edited. */
  function startBlank() {
    if (isEditing) {
      void navigate({ to: isSales ? '/app/sales' : '/app/purchases' })
      return
    }
    void navigate({
      replace: true,
      search: {},
      to: isSales ? '/app/sales/new' : '/app/purchases/new',
    })
    onCreateAnother()
  }

  /** Enter moves on in the header, as in the lines; it never saves early. */
  function handleFormKeyDown(event: React.KeyboardEvent<HTMLFormElement>) {
    if (event.key !== 'Enter' || event.defaultPrevented) return
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault()
      formRef.current?.requestSubmit()
      return
    }
    const field = event.target
    if (!(field instanceof HTMLInputElement)) return
    event.preventDefault()
    const fields = [
      ...(formRef.current?.querySelectorAll<HTMLElement>(
        'input:not([type=file], [aria-label="Scan barcode"]), textarea, button[data-voucher-cell], button[type=submit]',
      ) ?? []),
    ]
    fields[fields.indexOf(field) + 1]?.focus()
  }

  function computeLine(line: VoucherLineDraft, billDiscountShare?: string) {
    return computeVoucherLine(
      showsGst ? line : { ...line, gstRate: '0.00' },
      region,
      placeOfSupply,
      taxMode,
      companyState,
      billDiscountShare,
    )
  }

  function ensureTrailingEmptyRows(next: Array<VoucherLineDraft>) {
    const last = next.at(-1)
    if (last?.itemId) {
      return [...next, emptyVoucherLine(godown)]
    }
    return next
  }

  function salePriceContext(itemId: string, rateMode = taxMode) {
    return {
      // Without GST on the bill, a price that includes it is charged whole.
      taxMode: chargesGst ? rateMode : ('inclusive' as const),
      listRate: activePriceListId ? priceListRates[itemId] : undefined,
      wholesale: party?.wholesalePrice,
    }
  }

  /** Sales lines still at the item's own price follow their quantity. */
  function reprice(
    before: Array<VoucherLineDraft>,
    after: Array<VoucherLineDraft>,
    nextTaxMode = taxMode,
  ) {
    return isSales
      ? repriceLines(
          before,
          after,
          (id) => items.find((item) => item.id === id),
          (id) => salePriceContext(id),
          (id) => salePriceContext(id, nextTaxMode),
        )
      : convertLineRates(before, after)
  }

  function updateLine(key: string, patch: Partial<VoucherLineDraft>) {
    setLines((current) =>
      ensureTrailingEmptyRows(
        reprice(
          current,
          current.map((line) =>
            line.key === key ? { ...line, ...patch } : line,
          ),
        ),
      ),
    )
  }

  function handleGridKeyDown(
    event: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    column: 'quantity' | 'rate' | 'discountPercent',
  ) {
    if (event.key !== 'Enter') return
    event.preventDefault()
    const order: Array<'quantity' | 'rate' | 'discountPercent'> = [
      'quantity',
      'rate',
      'discountPercent',
    ]
    for (const cell of order.slice(order.indexOf(column) + 1)) {
      const next = document.querySelector<HTMLInputElement>(
        `[data-voucher-cell="${rowIndex}-${cell}"]`,
      )
      // A hidden column cannot take the cursor.
      if (next && next.getClientRects().length > 0) {
        next.focus()
        next.select()
        return
      }
    }
    // Like Tally, a finished line continues at the next line's item.
    if (focusVoucherCell(`${rowIndex + 1}-item`)) return
    addLine()
    requestAnimationFrame(() => focusVoucherCell(`${rowIndex + 1}-item`))
  }

  // A party created from this form is not in `parties` until the list refetches.
  function selectParty(nextPartyId: string, knownParty?: PartyRecord) {
    rememberParty(nextPartyId)
    const nextParty =
      knownParty ?? parties.find((entry) => entry.id === nextPartyId)
    setPartyId(nextPartyId)
    const nextListId = nextParty?.priceListId ?? null
    repriceOnListRef.current =
      isSales && nextListId !== null && nextListId !== activePriceListId
    setChosenDays(undefined)
    setPartyDetails({})
    if (isSales) {
      setLines((current) =>
        repriceForBuyer(
          current,
          (id) => items.find((item) => item.id === id),
          (id) => salePriceContext(id),
          {
            wholesale: Boolean(nextParty?.wholesalePrice),
            keepsPriceList:
              (nextParty?.priceListId ?? null) === activePriceListId,
          },
        ),
      )
    }
    if (nextParty) {
      applyPartySupply(nextParty.stateCode)
      // A composition supplier charges no GST.
      if (!isSales && isComposition(nextParty) !== isComposition(party)) {
        setLines((current) =>
          current.map((line) => {
            const item = items.find((entry) => entry.id === line.itemId)
            return item
              ? { ...line, gstRate: purchaseGstRate(item, nextParty) }
              : line
          }),
        )
      }
    }
  }

  const initialParty =
    initialPartyId && !partyId
      ? parties.find((entry) => entry.id === initialPartyId)
      : undefined
  const initialPartyApplied = React.useRef(false)
  React.useEffect(() => {
    if (!initialParty || initialPartyApplied.current) return
    initialPartyApplied.current = true
    selectParty(initialParty.id, initialParty)
  }, [initialParty])

  function applyCreatedParty(createdParty: PartyRecord) {
    selectParty(createdParty.id, createdParty)
  }

  function itemLineFields(item: ItemRecord, quantity = '1') {
    return {
      itemId: item.id,
      itemName: item.name,
      hsnCode: item.hsnCode,
      gstRate: isSales ? item.gstRate : purchaseGstRate(item, party),
      unit: item.baseUnit,
      unitFactor: '1',
      uqc: uqcForUnit(item.baseUnit),
      ...(isSales
        ? {
            ...resolveSalePrice(item, quantity, salePriceContext(item.id)),
            discountMode: 'percent' as const,
          }
        : { rate: item.purchaseRate }),
      godownName: godown,
      imeis: [],
      batchNo: '',
      expiryDate: '',
    }
  }

  function applyItemToLine(key: string, item: ItemRecord) {
    const line = lines.find((entry) => entry.key === key)
    updateLine(key, itemLineFields(item, line?.quantity))
    if (!isSales && item.tracksImei) setHandsetEntry({ lineKey: key })
  }

  /** Adds the item with this barcode to the bill; false when none has it. */
  function addScannedBarcode(code: string) {
    if (isSales && addScannedImei(code.trim())) return true
    if (!isSales && isValidImei(code.trim())) return receiveImei(code.trim())
    const item = findItemByBarcode(items, code)
    if (!item) {
      toast.error(`No item has barcode ${code.trim()}.`)
      return false
    }
    // A scan of a phone already on the bill keeps the handsets chosen.
    const next = addScannedItem(lines, itemLineFields(item))
    setLines(ensureTrailingEmptyRows(reprice(lines, next)))
    if (!isSales && item.tracksImei) {
      const line = next.find((entry, index) => entry !== lines[index])
      if (line) setHandsetEntry({ lineKey: line.key })
    }
    return true
  }

  /** Starts the next handset of a phone on this purchase bill. */
  function receiveImei(number: string) {
    const has = (entry: { imei1: string; imei2?: string }) =>
      entry.imei1 === number || entry.imei2 === number
    if (lines.some((line) => line.imeis?.some(has))) {
      toast.error(`IMEI ${number} is already on this bill.`)
      return false
    }
    if (handsets.some(has)) {
      toast.error(`IMEI ${number} is already recorded.`)
      return false
    }
    const onThisBill = lines.flatMap((line) =>
      (line.imeis ?? []).map((entry) => ({ ...entry, itemId: line.itemId })),
    )
    const phones = phonesForImei(
      number,
      [...handsets, ...onThisBill],
      lineAwaitingImei(lines, tracksImei)?.itemId,
    ).filter(tracksImei)
    if (phones.length === 0) {
      toast.error('New model. Select an item with Track IMEI on, then scan.')
      return false
    }
    if (phones.length === 1) receivePhone(phones[0], number)
    else setPhoneChoice({ number, itemIds: phones })
    return true
  }

  /** Opens the IMEI popup for this phone, adding it to the bill if needed. */
  function receivePhone(itemId: string, number: string) {
    const item = items.find((entry) => entry.id === itemId)
    if (!item) return
    const awaiting = lineAwaitingImei(
      lines.filter((line) => line.itemId === itemId),
      tracksImei,
    )
    const existing = awaiting ?? lines.find((line) => line.itemId === itemId)
    if (existing) {
      setHandsetEntry({ lineKey: existing.key, scanned: number })
      return
    }
    const next = addScannedItem(lines, itemLineFields(item))
    setLines(ensureTrailingEmptyRows(next))
    const added = next.find((line) => line.itemId === itemId)
    if (added) setHandsetEntry({ lineKey: added.key, scanned: number })
  }

  /** Handsets this bill can sell: in stock, or on the invoice being edited. */
  function sellableHandsets(itemId: string, godownName: string) {
    return handsets.filter(
      (unit) =>
        unit.itemId === itemId &&
        (unit.status === 'in_stock'
          ? !unit.godownName || !godownName || unit.godownName === godownName
          : Boolean(editInvoiceId) && unit.salesInvoiceId === editInvoiceId),
    )
  }

  function addScannedImei(number: string) {
    const unit = handsets.find(
      (entry) =>
        number !== '' && (entry.imei1 === number || entry.imei2 === number),
    )
    const item = items.find((entry) => entry.id === unit?.itemId)
    if (!unit || !item) return false
    if (!sellableHandsets(item.id, godown).some((e) => e.id === unit.id)) {
      toast.error(`IMEI ${number} is not in stock.`)
      return true
    }
    if (
      lines.some((line) =>
        line.imeis?.some((entry) => entry.imei1 === unit.imei1),
      )
    ) {
      toast.error(`IMEI ${number} is already on this bill.`)
      return true
    }
    const handset = { imei1: unit.imei1, imei2: unit.imei2 }
    setLines((current) => {
      const existing = current.find(
        (line) => line.itemId === item.id && line.godownName === godown,
      )
      if (existing) {
        const imeis = [...(existing.imeis ?? []), handset]
        return reprice(
          current,
          current.map((line) =>
            line === existing
              ? { ...line, imeis, quantity: String(imeis.length) }
              : line,
          ),
        )
      }
      const added = addScannedItem(current, itemLineFields(item))
      return ensureTrailingEmptyRows(
        added.map((line) =>
          line.itemId === item.id && line.godownName === godown
            ? { ...line, imeis: [handset] }
            : line,
        ),
      )
    })
    return true
  }

  function selectItem(key: string, itemId: string) {
    const item = items.find((entry) => entry.id === itemId)
    if (!item) return
    applyItemToLine(key, item)
  }

  function openItemCreate(lineKey: string) {
    setItemCreateLineKey(lineKey)
    setItemCreateOpen(true)
  }

  function handleItemCreated(item: ItemRecord) {
    const lineKey = itemCreateLineKey
    setItemCreateLineKey(null)
    if (lineKey) {
      applyItemToLine(lineKey, item)
    }
  }

  function handleHeaderGodownChange(nextGodown: string) {
    setGodown(nextGodown)
    setLines((current) =>
      current.map((line) =>
        !line.itemId || line.godownName === godown
          ? { ...line, godownName: nextGodown }
          : line,
      ),
    )
  }

  function addLine() {
    setLines((current) => [...current, emptyVoucherLine(godown)])
  }

  function addItems(picked: Array<PickedItem>) {
    const added = picked.map(({ item, quantity }) => ({
      ...emptyVoucherLine(godown),
      ...itemLineFields(item, quantity),
      quantity,
    }))
    setLines((current) =>
      appendItemLines(current, added, () => emptyVoucherLine(godown)),
    )
  }

  function removeLine(key: string) {
    setLines((current) => {
      const next = current.filter((line) => line.key !== key)
      return next.length === 0
        ? createEmptyVoucherLines(1, godown)
        : ensureTrailingEmptyRows(next)
    })
  }

  /** Opens the saved bill, or clears the form for the next one. */
  function showSaved(target: VoucherPreviewTarget, startsNew: boolean) {
    if (startsNew) {
      toast.success(
        `${isSales ? 'Sale' : 'Purchase'} ${target.number ?? ''} saved`,
        {
          action: {
            label: 'Open',
            onClick: () =>
              void navigate({
                to: isSales ? '/app/sales' : '/app/purchases',
                search: { view: target.id },
              }),
          },
        },
      )
      startBlank()
      return
    }
    setPreviewTarget(target)
    setPreviewOpen(true)
  }

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!companyId || !company) {
      reportSaveError('Workspace is still loading. Try again in a moment.')
      return
    }
    if (saving || previewTarget || draft.loading) return
    if (withholdingRateProblem(taxRate)) {
      document.getElementById('withholding-rate')?.focus()
      return
    }
    setTried(true)
    if (hasVoucherProblems(found) || !party) {
      focusFirstInvalid(formRef.current)
      return
    }
    // The message is already under the payment lines.
    if (takesPayment && settlePaymentDrafts(payable, payments).error) {
      document.getElementById('sales-payment-0')?.focus()
      return
    }
    const companyStateCode = companyState
    if (!isValidStateCode(companyStateCode)) {
      reportSaveError('Add your state in business settings before saving.')
      return
    }
    const filledLines = computedLines.filter((line) => line.itemId)
    const resolvedPlaceOfSupply = supplyState
    const submitter = (event.nativeEvent as SubmitEvent).submitter
    const startsNew =
      submitter instanceof HTMLButtonElement && submitter.value === 'new'

    const requiredLedgers = isSales
      ? ['sales', 'output_gst', 'customer_receivable', 'cash']
      : ['purchase', 'input_gst', 'supplier_payable', 'stock_in_hand']

    for (const key of requiredLedgers) {
      if (!ledgerBySystemKey[key]) {
        reportSaveError('Set up default accounts in Chart of accounts first.')
        return
      }
    }

    const salesAccountId = ledgerBySystemKey.sales as string
    const outputGstAccountId = ledgerBySystemKey.output_gst as string
    const receivableAccountId = ledgerBySystemKey.customer_receivable as string
    const cashAccountId = ledgerBySystemKey.cash as string
    const purchaseAccountId = ledgerBySystemKey.purchase as string
    const inputGstAccountId = ledgerBySystemKey.input_gst as string
    const payableAccountId = ledgerBySystemKey.supplier_payable as string
    const stockAccountId = ledgerBySystemKey.stock_in_hand as string
    const cogsAccountId = ledgerBySystemKey.cogs

    if (isSales && !activeFinancialYearId) {
      reportSaveError('No active financial year. Set one in Company settings.')
      return
    }

    try {
      if (isSales) {
        if (editInvoiceId && !prefillApplied) {
          reportSaveError('The invoice to edit has not loaded yet.')
          return
        }
        const invoice = await postSales.mutateAsync({
          companyId,
          companyStateCode,
          companyGstin: company.gstin,
          companyAddressLine1: company.addressLine1,
          companyAddressLine2: company.addressLine2,
          companyCity: company.city,
          companyPincode: company.pincode,
          customerId: party.id,
          customerStateCode: gstPartyState,
          placeOfSupply: resolvedPlaceOfSupply,
          financialYearId: activeFinancialYearId ?? undefined,
          series: effectiveSeries,
          invoiceNumber: customInvoiceNumber.trim() || undefined,
          invoiceDate: voucherDate,
          dueDate: dueDate || voucherDate,
          ...partyDetails,
          terms: billTerms,
          poReference,
          transportMode,
          vehicleNo,
          lrNumber,
          challanRef,
          paymentMode,
          payments: takesPayment
            ? paymentDraftInputs(payable, payments)
            : undefined,
          taxMode,
          narration,
          freight,
          packing,
          roundOff,
          billDiscount,
          godownName: godown,
          salesAccountId,
          outputGstAccountId,
          receivableAccountId,
          cashAccountId,
          cogsAccountId,
          stockAccountId,
          replacesInvoiceId: editInvoiceId,
          tcsRate: taxRate,
          salesperson,
          draftId: draft.draftId,
          lines: filledLines.map((line) => ({
            itemId: line.itemId,
            description: line.itemName,
            quantity: line.quantity,
            unit: line.unit,
            unitFactor: line.unitFactor,
            rate: line.rate,
            gstRate: line.gstRate,
            discountPercent: lineDiscountPercent(line),
            note: line.note,
            freeQuantity: line.freeQuantity,
            godownName: line.godownName || godown,
            imeis: tracksImei(line.itemId) ? line.imeis : undefined,
            batchNo: line.batchNo || undefined,
          })),
        })
        trackEvent('sales_invoice_created')
        await billFile.attach('sales', companyId, invoice.id)
        if (sourceDocumentId) {
          await markDocumentConverted.mutateAsync({
            companyId,
            documentId: sourceDocumentId,
            invoiceId: invoice.id,
          })
          await queryClient.invalidateQueries({
            queryKey: trpc.salesDocuments.list.queryKey({ companyId }),
          })
        }
        setCustomInvoiceNumber('')
        void queryClient.invalidateQueries({
          queryKey: trpc.payments.pathKey(),
        })
        showSaved(
          {
            kind: 'sales',
            id: invoice.id,
            number: invoice.invoiceNumber,
          },
          startsNew,
        )
        void askForProductUpdates()
      } else {
        if (editBillId && !prefillApplied) {
          reportSaveError('The bill to edit has not loaded yet.')
          return
        }
        const bill = await postPurchase.mutateAsync({
          companyId,
          companyStateCode,
          companyGstin: company.gstin,
          companyAddressLine1: company.addressLine1,
          companyAddressLine2: company.addressLine2,
          companyCity: company.city,
          companyPincode: company.pincode,
          financialYearStart: company.financialYearStart,
          supplierId: party.id,
          supplierStateCode: gstPartyState,
          placeOfSupply: resolvedPlaceOfSupply,
          supplierBillNumber: supplierBillNo.trim(),
          billDate: voucherDate,
          dueDate: dueDate || voucherDate,
          replacesBillId: editBillId,
          poReference,
          transportMode,
          vehicleNo,
          lrNumber,
          challanRef,
          taxMode,
          reverseCharge: billIsReverseCharge || undefined,
          narration,
          freight,
          packing,
          roundOff,
          billDiscount,
          billDiscountBeforeGst: beforeGst,
          godownName: godown,
          purchaseAccountId,
          inputGstAccountId,
          payableAccountId,
          stockAccountId,
          skipStockMovement: Boolean(sourceGrnId),
          payments: paymentDraftInputs(payable, payments),
          tdsRate: taxRate,
          draftId: draft.draftId,
          lines: filledLines.map((line) => ({
            itemId: line.itemId,
            description: line.itemName,
            quantity: line.quantity,
            unit: line.unit,
            unitFactor: line.unitFactor,
            rate: line.rate,
            gstRate: line.gstRate,
            discountPercent: lineDiscountPercent(line),
            note: line.note,
            freeQuantity: line.freeQuantity,
            godownName: line.godownName || godown,
            imeis: tracksImei(line.itemId) ? line.imeis : undefined,
            batchNo: line.batchNo,
            expiryDate: line.expiryDate,
          })),
        })
        trackEvent('purchase_bill_created')
        if (sourceGrnId) {
          await markGrnConverted.mutateAsync({
            companyId,
            grnId: sourceGrnId,
            billId: bill.id,
          })
          await queryClient.invalidateQueries({
            queryKey: trpc.purchaseGrns.list.queryKey({ companyId }),
          })
        }
        await billFile.attach('purchase', companyId, bill.id)
        showSaved(
          {
            kind: 'purchase',
            id: bill.id,
            number: bill.supplierBillNumber,
          },
          startsNew,
        )
      }
      await draft.refresh()
      await refreshVouchers()
    } catch (error) {
      // The stock on screen may be what made the save fail.
      if (isSales) void stockQuery.refetch()
      reportSaveError(error, 'Could not save the bill')
    }
  }

  const onBill = new Set(lines.map((line) => line.itemId))
  const activeItems = items.filter(
    (entry) => entry.isActive !== false || onBill.has(entry.id),
  )
  const itemOptions = activeItems.map((entry) => ({
    value: entry.id,
    label: entry.name,
    keywords: `${entry.hsnCode} ${entry.barcode ?? ''}`.trim(),
    description: `HSN ${entry.hsnCode} · ${entry.gstRate}% · ${entry.baseUnit}`,
  }))

  const transportFilledCount = countFilled(
    poReference,
    challanRef,
    transportMode,
    vehicleNo,
    lrNumber,
  )
  const chargesFilledCount = countFilled(
    narration,
    billTerms,
    freight !== '0.00' ? freight : '',
    packing !== '0.00' ? packing : '',
  )

  return (
    <WorkspacePage
      actions={
        <div className="flex flex-wrap gap-2">
          <DraftsButton kind={mode} onDeleted={draft.forget} />
          <Button asChild variant="outline">
            <Link to={isSales ? '/app/sales' : '/app/purchases'}>
              {isSales ? 'All sales' : 'All purchases'}
            </Link>
          </Button>
        </div>
      }
      title={
        isEditing
          ? isSales
            ? 'Edit sale'
            : 'Edit purchase'
          : isSales
            ? 'New sale'
            : 'New purchase'
      }
    >
      <form
        className="flex flex-col gap-4 pb-[calc(5.75rem+env(safe-area-inset-bottom,0px))] sm:pb-24"
        onFocusCapture={stopAutoFocus}
        onKeyDownCapture={() => {
          touchedRef.current = true
        }}
        onPointerDownCapture={() => {
          touchedRef.current = true
          stopAutoFocus()
        }}
        noValidate
        onKeyDown={handleFormKeyDown}
        onSubmit={handleSave}
        ref={formRef}
      >
        <div className="flex flex-col gap-4">
          <section className="flex flex-col gap-4 rounded-lg bg-card p-4 shadow-(--elevation-1)">
            <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_1fr]">
              <VoucherPartyField
                error={problems?.party}
                isSales={isSales}
                onCreate={() => setPartyCreateOpen(true)}
                onPicked={() => {
                  if (isSales || supplierBillNo) focusVoucherCell('0-item')
                  else billNumberRef.current?.focus()
                }}
                onSelect={selectParty}
                parties={parties}
                party={party}
                onEditDetails={
                  isSales && !detailsOpen
                    ? () => setDetailsOpen(true)
                    : undefined
                }
                placeOfSupply={placeOfSupply}
                recentIds={recentIds}
                region={region}
                showsGst={showsGst}
                value={partyId}
              />
              <div
                className={cn(
                  'grid grid-cols-2 gap-4 self-start sm:grid-cols-3',
                  isSales ? 'xl:grid-cols-6' : 'xl:grid-cols-4',
                )}
              >
                {isSales ? (
                  <FormField label="Invoice no.">
                    {(control) => (
                      <Input
                        {...control}
                        autoComplete="off"
                        maxLength={16}
                        onChange={(event) =>
                          setCustomInvoiceNumber(event.target.value)
                        }
                        placeholder={`${effectiveSeries || 'Series'} · auto`}
                        value={customInvoiceNumber}
                      />
                    )}
                  </FormField>
                ) : (
                  <FormField
                    error={problems?.supplierBillNumber}
                    label="Supplier bill no."
                    required
                  >
                    {(control) => (
                      <Input
                        {...control}
                        autoComplete="off"
                        onChange={(event) =>
                          setSupplierBillNo(event.target.value)
                        }
                        ref={billNumberRef}
                        value={supplierBillNo}
                      />
                    )}
                  </FormField>
                )}
                <FormField label={isSales ? 'Date' : 'Bill date'}>
                  {(control) => (
                    <DatePicker
                      formatValue={formatMediumDate}
                      id={control.id}
                      onChange={setVoucherDate}
                      value={voucherDate}
                    />
                  )}
                </FormField>
                {isSales ? (
                  <FormField label="Payment">
                    {(control) => (
                      <Select
                        onValueChange={(value) => {
                          const nextMode = value as 'credit' | 'cash'
                          setPaymentMode(nextMode)
                        }}
                        value={paymentMode}
                      >
                        <SelectTrigger {...control} className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            <SelectItem value="credit">Credit</SelectItem>
                            <SelectItem value="cash">Cash</SelectItem>
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    )}
                  </FormField>
                ) : null}
                {!(isSales && paymentMode === 'cash') &&
                (settings.useDueDates || (isEditing && dueDate)) ? (
                  <>
                    <FormField label="Payment terms">
                      {(control) => (
                        <Select
                          onValueChange={(value) => {
                            // The select reports '' while it swaps options.
                            if (!value) return
                            if (value === 'custom') {
                              setPickedDueDate(dueDate || voucherDate)
                              setChosenDays(null)
                            } else setChosenDays(Number(value))
                          }}
                          value={
                            creditDays === null ? 'custom' : String(creditDays)
                          }
                        >
                          <SelectTrigger {...control} className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              {creditDayChoices(partyDays).map((days) => (
                                <SelectItem key={days} value={String(days)}>
                                  {days === 0 ? 'Same day' : `${days} days`}
                                </SelectItem>
                              ))}
                              <SelectItem value="custom">Other date</SelectItem>
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      )}
                    </FormField>
                    <FormField label="Due date">
                      {(control) => (
                        <DatePicker
                          formatValue={formatMediumDate}
                          id={control.id}
                          onChange={(value) => {
                            setChosenDays(null)
                            setPickedDueDate(value)
                          }}
                          value={dueDate}
                        />
                      )}
                    </FormField>
                  </>
                ) : null}
                {isSales ? (
                  <SalespersonField
                    onChange={setSalesperson}
                    value={salesperson}
                  />
                ) : null}
              </div>
            </div>
            {isSales && party && detailsOpen ? (
              <BillPartyDetailsFields
                details={partyDetails}
                onChange={setPartyDetails}
                party={party}
              />
            ) : null}
          </section>

          <section className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-medium">Items</h2>
                {chargesGst ? (
                  <Select
                    disabled={billIsReverseCharge}
                    onValueChange={(value) => {
                      const next = value as TaxMode
                      setTaxMode(next)
                      setLines((current) => reprice(current, current, next))
                    }}
                    value={taxMode}
                  >
                    <SelectTrigger aria-label="Rates are" size="sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="exclusive">
                          Rates without GST
                        </SelectItem>
                        <SelectItem value="inclusive">
                          Rates with GST
                        </SelectItem>
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                ) : null}
              </div>
              <div className="flex flex-1 items-center justify-end gap-2">
                <InputGroup className="max-w-56">
                  <InputGroupAddon>
                    <ScanBarcodeIcon />
                  </InputGroupAddon>
                  <InputGroupInput
                    aria-label="Scan barcode"
                    inputMode="numeric"
                    onChange={(event) => setScanCode(event.target.value)}
                    onKeyDown={(event) => {
                      // Scanners type the code and press Enter.
                      if (event.key !== 'Enter') return
                      event.preventDefault()
                      if (!scanCode.trim()) return
                      if (addScannedBarcode(scanCode)) setScanCode('')
                      else event.currentTarget.select()
                    }}
                    placeholder="Scan barcode or IMEI"
                    value={scanCode}
                  />
                </InputGroup>
                <Button onClick={addLine} type="button" variant="outline">
                  <PlusIcon data-icon="inline-start" />
                  Add row
                </Button>
                <AddItemsDialog items={items} onAdd={addItems} />
              </div>
            </div>
            {editInvoiceId && loadedInvoice ? (
              <Badge className="w-fit" role="status" variant="info">
                Replaces {loadedInvoice.invoiceNumber}
              </Badge>
            ) : null}
            {chargesGst ? null : (
              <Badge className="w-fit" role="status" variant="warning">
                No GST: your company has no GSTIN
              </Badge>
            )}
            {isExport && chargesGst ? (
              <Badge className="w-fit" role="status" variant="gst">
                Export under LUT: no GST
              </Badge>
            ) : null}
            <VoucherLinesGrid
              companyId={companyId}
              isSales={isSales}
              itemOptions={itemOptions}
              lines={computedLines}
              onCellKeyDown={handleGridKeyDown}
              onChooseHandsets={(lineKey) => setHandsetEntry({ lineKey })}
              onCreateItem={openItemCreate}
              onItemPicked={(row) => focusVoucherCell(`${row}-quantity`)}
              onDuplicateLine={(key) =>
                setLines((current) =>
                  ensureTrailingEmptyRows(duplicateLine(current, key)),
                )
              }
              onInsertLine={(key) =>
                setLines((current) =>
                  insertLineAbove(current, key, emptyVoucherLine(godown)),
                )
              }
              onMoveLine={(key, step) =>
                setLines((current) =>
                  ensureTrailingEmptyRows(moveLine(current, key, step)),
                )
              }
              onRemoveLine={removeLine}
              onRowFocus={(row) => {
                activeRowIndexRef.current = row
              }}
              onSelectItem={selectItem}
              onUpdateLine={updateLine}
              partyId={partyId}
              problems={problems?.lines ?? {}}
              region={region}
              reverseCharge={billIsReverseCharge}
              showsGst={showsGst}
              totalQuantity={formatTotalQuantity(lines)}
              itemBaseUnit={(id) =>
                items.find((item) => item.id === id)?.baseUnit
              }
              showsLastPrices={settings.showLastPrices}
              stock={stock}
              taxMode={taxMode}
              tracksImei={tracksImei}
              tracksBatch={tracksBatch}
              batches={batchesQuery.data ?? []}
            />
          </section>

          <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
            <div className="flex min-w-0 flex-col gap-2">
              <Collapsible
                className="group/collapsible min-w-0"
                onOpenChange={setChargesOpen}
                open={
                  chargesOpen ||
                  !isValidAmount(freight) ||
                  !isValidAmount(packing)
                }
              >
                <CollapsibleTrigger asChild>
                  <CollapsibleSectionTrigger
                    filledCount={chargesFilledCount}
                    title="Charges & notes"
                  />
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <section className="grid gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-3">
                    <AmountField
                      id="freight"
                      label="Freight"
                      onValueChange={setFreight}
                      value={freight}
                    />
                    <AmountField
                      id="packing"
                      label="Packing"
                      onValueChange={setPacking}
                      value={packing}
                    />
                    <div className="flex flex-col gap-1.5 sm:col-span-2">
                      <Label
                        className="text-xs font-normal text-muted-foreground"
                        htmlFor="narration"
                      >
                        Note
                      </Label>
                      <Textarea
                        id="narration"
                        onChange={(event) => setNarration(event.target.value)}
                        rows={2}
                        value={narration}
                      />
                    </div>
                    {isSales ? (
                      <div className="flex flex-col gap-1.5 sm:col-span-2">
                        <Label
                          className="text-xs font-normal text-muted-foreground"
                          htmlFor="bill-terms"
                        >
                          Terms & conditions
                        </Label>
                        <Textarea
                          id="bill-terms"
                          maxLength={2000}
                          onChange={(event) => setBillTerms(event.target.value)}
                          placeholder={company?.invoiceTerms}
                          rows={2}
                          value={billTerms}
                        />
                      </div>
                    ) : null}
                  </section>
                </CollapsibleContent>
              </Collapsible>
              <Collapsible
                className="group/collapsible min-w-0"
                onOpenChange={setOptionsOpen}
                open={optionsOpen || Boolean(problems?.placeOfSupply)}
              >
                <CollapsibleTrigger asChild>
                  <CollapsibleSectionTrigger
                    filledCount={billIsReverseCharge ? 1 : undefined}
                    title={
                      isSales
                        ? 'GST, godown, series & attachment'
                        : 'GST, godown & attachment'
                    }
                  />
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <section className="grid gap-3 pt-2 sm:grid-cols-2">
                    {isSales ? (
                      <div className="flex flex-col gap-1.5">
                        <span className="text-xs text-muted-foreground">
                          GST type
                        </span>
                        <Select
                          onValueChange={(value) =>
                            handleRegionChange(value as SupplyRegion)
                          }
                          value={region}
                        >
                          <SelectTrigger
                            aria-label="GST type"
                            className="w-full"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              <SelectItem value="local">
                                Same state (CGST + SGST)
                              </SelectItem>
                              <SelectItem value="central">
                                Other state (IGST)
                              </SelectItem>
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      </div>
                    ) : null}
                    <div className="flex flex-col gap-1.5">
                      <span className="text-xs text-muted-foreground">
                        Place of supply
                      </span>
                      <Select
                        onValueChange={setPlaceOfSupply}
                        value={placeOfSupply}
                      >
                        <SelectTrigger
                          aria-invalid={
                            problems?.placeOfSupply ? true : undefined
                          }
                          aria-label="Place of supply"
                          className="w-full"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {(isSales && isExportSupply(party?.stateCode)
                              ? supplyStates
                              : indianStates
                            ).map((state) => (
                              <SelectItem key={state.code} value={state.code}>
                                {state.name} ({state.code})
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                      <FieldError>{problems?.placeOfSupply}</FieldError>
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <span className="text-xs text-muted-foreground">
                        Godown
                      </span>
                      <Select
                        onValueChange={handleHeaderGodownChange}
                        value={godown}
                      >
                        <SelectTrigger aria-label="Godown" className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {godownNames.map((entry) => (
                              <SelectItem key={entry} value={entry}>
                                {entry}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </div>
                    {isSales ? (
                      <div className="flex flex-col gap-1.5">
                        <span className="text-xs text-muted-foreground">
                          Invoice series
                        </span>
                        <Select
                          onValueChange={(value) => {
                            setAddingSeries(value === NEW_SERIES)
                            if (value !== NEW_SERIES) setSeries(value)
                          }}
                          value={addingSeries ? NEW_SERIES : series}
                        >
                          <SelectTrigger
                            aria-label="Invoice series"
                            className="w-full"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              {salesSeriesChoices.map((entry) => (
                                <SelectItem key={entry} value={entry}>
                                  {entry}
                                </SelectItem>
                              ))}
                              <SelectItem value={NEW_SERIES}>
                                New series…
                              </SelectItem>
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                        {addingSeries ? (
                          <Input
                            aria-label="New series prefix"
                            autoComplete="off"
                            className="font-mono uppercase"
                            maxLength={11}
                            onChange={(event) =>
                              setSeriesDraft(event.target.value)
                            }
                            placeholder="EXP"
                            value={seriesDraft}
                          />
                        ) : null}
                      </div>
                    ) : (
                      <>
                        <Label className="flex items-center gap-2 self-end py-2 text-sm font-normal">
                          <Checkbox
                            checked={reverseCharge}
                            onCheckedChange={(checked) => {
                              setReverseCharge(checked === true)
                              if (checked) setTaxMode('exclusive')
                            }}
                          />
                          Reverse charge
                        </Label>
                      </>
                    )}
                    <div className="flex flex-col gap-1.5 sm:col-span-2">
                      <Label
                        className="text-xs font-normal text-muted-foreground"
                        htmlFor="bill-attachment"
                      >
                        Photo or PDF of the bill
                      </Label>
                      <Input
                        accept="image/*,.pdf"
                        id="bill-attachment"
                        onChange={(event) =>
                          billFile.setFile(event.target.files?.[0] ?? null)
                        }
                        type="file"
                      />
                      {/* The box comes back empty after the section closes. */}
                      {billFile.file ? (
                        <p className="truncate text-xs">
                          Attached: {billFile.file.name}
                        </p>
                      ) : null}
                    </div>
                  </section>
                </CollapsibleContent>
              </Collapsible>
              <Collapsible className="group/collapsible" defaultOpen={false}>
                <CollapsibleTrigger asChild>
                  <CollapsibleSectionTrigger
                    filledCount={transportFilledCount}
                    title="Delivery & order details"
                  />
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <section className="grid gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-3">
                    <div className="flex flex-col gap-1.5">
                      <Label
                        className="text-xs font-normal text-muted-foreground"
                        htmlFor="po-ref"
                      >
                        {isSales ? "Customer's order no." : 'Our order no.'}
                      </Label>
                      <Input
                        id="po-ref"
                        onChange={(event) => setPoReference(event.target.value)}
                        value={poReference}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label
                        className="text-xs font-normal text-muted-foreground"
                        htmlFor="challan-ref"
                      >
                        Challan no.
                      </Label>
                      <Input
                        id="challan-ref"
                        onChange={(event) => setChallanRef(event.target.value)}
                        value={challanRef}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label
                        className="text-xs font-normal text-muted-foreground"
                        htmlFor="transport-mode"
                      >
                        Sent by
                      </Label>
                      <Input
                        id="transport-mode"
                        onChange={(event) =>
                          setTransportMode(event.target.value)
                        }
                        placeholder="Road / Rail"
                        value={transportMode}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label
                        className="text-xs font-normal text-muted-foreground"
                        htmlFor="vehicle-no"
                      >
                        Vehicle no.
                      </Label>
                      <Input
                        id="vehicle-no"
                        onChange={(event) => setVehicleNo(event.target.value)}
                        value={vehicleNo}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label
                        className="text-xs font-normal text-muted-foreground"
                        htmlFor="lr-number"
                      >
                        LR / tracking no.
                      </Label>
                      <Input
                        id="lr-number"
                        onChange={(event) => setLrNumber(event.target.value)}
                        value={lrNumber}
                      />
                    </div>
                  </section>
                </CollapsibleContent>
              </Collapsible>
            </div>

            <VoucherTotals
              grandTotal={payable}
              quantity={formatTotalQuantity(lines)}
              rows={totalRows}
              footer={
                <>
                  {isSales && settings.showProfit ? (
                    <BillProfit
                      billDiscount={totals.billDiscountAmount}
                      items={items}
                      lines={computedLines}
                      stock={stockQuery.data ?? []}
                    />
                  ) : null}
                  {takesPayment ? (
                    <PaymentReceived
                      {...(isSales
                        ? {}
                        : {
                            title: 'Payment made',
                            fullLabel: 'Paid in full',
                          })}
                      drafts={payments}
                      onChange={setPayments}
                      total={payable}
                    />
                  ) : null}
                </>
              }
            >
              <AmountField
                id="bill-discount"
                inline
                label="Bill discount"
                mode={billDiscountMode}
                onModeChange={setBillDiscountMode}
                onValueChange={setBillDiscountInput}
                value={billDiscountInput}
              />
              {isSales ? null : (
                <ToggleGroup
                  aria-label="Discount applies"
                  className="w-full"
                  onValueChange={(next) => {
                    if (next) setDiscountBeforeGst(next === 'before')
                  }}
                  size="sm"
                  spacing={0}
                  type="single"
                  value={beforeGst ? 'before' : 'after'}
                  variant="outline"
                >
                  <ToggleGroupItem className="flex-1" value="before">
                    Before GST
                  </ToggleGroupItem>
                  <ToggleGroupItem className="flex-1" value="after">
                    After GST
                  </ToggleGroupItem>
                </ToggleGroup>
              )}
              <AmountField
                action={
                  <ToggleGroup
                    aria-label="Round off to a whole rupee"
                    onValueChange={(next) => {
                      // Pressing the active one again clears the round off.
                      if (!next) setRoundOffInput('0.00')
                      setRoundOffMode((next || 'manual') as RoundOffMode)
                    }}
                    size="sm"
                    spacing={0}
                    type="single"
                    value={
                      roundOffMode === 'down' || roundOffMode === 'up'
                        ? roundOffMode
                        : ''
                    }
                    variant="outline"
                  >
                    <ToggleGroupItem aria-label="Round down" value="down">
                      −
                    </ToggleGroupItem>
                    <ToggleGroupItem aria-label="Round up" value="up">
                      +
                    </ToggleGroupItem>
                  </ToggleGroup>
                }
                id="roundoff"
                inline
                label="Round off"
                onValueChange={(next) => {
                  setRoundOffMode('manual')
                  setRoundOffInput(next)
                }}
                value={roundOff}
              />
              {showsTaxRate ? (
                <WithholdingField
                  amount={withholding.amount}
                  label={isSales ? 'TCS' : 'TDS'}
                  onRateChange={setTaxRate}
                  rate={taxRate}
                />
              ) : null}
            </VoucherTotals>
          </section>
        </div>

        <div
          className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur supports-[backdrop-filter]:bg-background/80 print:hidden md:right-2 md:left-[var(--sidebar-width)] md:transition-[left] md:duration-200 md:ease-linear group-has-data-[state=collapsed]/sidebar-wrapper:md:left-[var(--sidebar-width-icon)]"
          data-ui="chrome"
        >
          <div className="flex w-full items-center justify-between gap-3">
            <div className="flex min-w-0 flex-col">
              <span className="text-xs text-muted-foreground">Total</span>
              <span className="truncate text-lg font-semibold tabular-nums">
                {formatInr(payable)}
              </span>
            </div>
            <div className="flex shrink-0 gap-2">
              {canDraft ? (
                <Button
                  disabled={saving || draft.saving || draft.loading}
                  onClick={() => void saveDraft()}
                  size="lg"
                  type="button"
                  variant="ghost"
                >
                  Save draft
                </Button>
              ) : null}
              {isEditing ? null : (
                <Button
                  disabled={saving}
                  ref={saveAndNewRef}
                  size="lg"
                  type="submit"
                  value="new"
                  variant="outline"
                >
                  Save & new
                </Button>
              )}
              <Button disabled={saving} size="lg" type="submit">
                {saving ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </div>
        </div>
      </form>

      <VoucherPreviewSheet
        onCreateAnother={onCreateAnother}
        onOpenChange={(open) => {
          setPreviewOpen(open)
          // The bill is saved, so its form must not be there to save again.
          if (!open) startBlank()
        }}
        open={previewOpen}
        target={previewTarget}
      />

      <CreatePartyDialog
        defaultPartyType={isSales ? 'customer' : 'supplier'}
        lockPartyType
        onCreated={applyCreatedParty}
        onOpenChange={setPartyCreateOpen}
        open={partyCreateOpen}
      />
      {lines
        .filter((line) => line.key === handsetEntry?.lineKey)
        .map((line) => (
          <HandsetDialog
            available={
              isSales
                ? sellableHandsets(line.itemId, line.godownName || godown)
                : undefined
            }
            itemName={line.itemName}
            key={line.key}
            onClose={() => setHandsetEntry(null)}
            onSave={(imeis) =>
              updateLine(line.key, {
                imeis,
                // A purchase can leave some handsets without a number.
                quantity:
                  imeis.length > (isSales ? 0 : Number(line.quantity) || 0)
                    ? String(imeis.length)
                    : line.quantity,
              })
            }
            quantity={line.quantity}
            scanned={handsetEntry?.scanned}
            value={line.imeis ?? []}
          />
        ))}
      <CommandDialog
        description="Select the phone with this IMEI"
        onOpenChange={(next) => {
          if (!next) setPhoneChoice(null)
        }}
        open={phoneChoice !== null}
        title={`Select phone for IMEI ${phoneChoice?.number ?? ''}`}
      >
        <CommandInput
          placeholder={`Select phone for IMEI ${phoneChoice?.number ?? ''}`}
        />
        <CommandList>
          <CommandEmpty>No phones found.</CommandEmpty>
          <CommandGroup>
            {items
              .filter((item) => phoneChoice?.itemIds.includes(item.id))
              .map((item) => (
                <CommandItem
                  key={item.id}
                  onSelect={() => {
                    if (phoneChoice) receivePhone(item.id, phoneChoice.number)
                    setPhoneChoice(null)
                  }}
                  value={`${item.name} ${item.id}`}
                >
                  <span className="truncate">{item.name}</span>
                </CommandItem>
              ))}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
      <CreateItemDialog
        onCreated={handleItemCreated}
        onOpenChange={(next) => {
          setItemCreateOpen(next)
          if (!next) setItemCreateLineKey(null)
        }}
        open={itemCreateOpen}
      />
      {guard.dialog}
    </WorkspacePage>
  )
}
