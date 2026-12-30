import * as React from 'react'
import { isValidImei, phonesForImei } from '#/features/inventory/imei.ts'
import { HandsetDialog } from '#/features/inventory/components/handset-dialog.tsx'
import { Link } from '@tanstack/react-router'
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  ChevronDownIcon,
  PlusIcon,
  ScanBarcodeIcon,
  Trash2Icon,
} from 'lucide-react'
import { toast } from 'sonner'

import { trackEvent } from '#/features/analytics/events.ts'
import { Badge } from '#/components/ui/badge.tsx'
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table.tsx'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group.tsx'
import { Textarea } from '#/components/ui/textarea.tsx'
import { MasterLookup } from '#/features/app-shell/components/master-lookup.tsx'
import { WorkspacePage } from '#/features/app-shell/components/workspace-page.tsx'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import {
  indianStates,
  supplyStates,
  purchaseSeriesOptions,
  salesSeriesOptions,
  stateLabel,
  uqcForUnit,
} from '#/features/app-shell/data/india-masters.ts'
import { isExportSupply } from '#/features/gst/export-supply.ts'
import { ItemPricesPopover } from '#/features/accounting/components/item-prices-popover.tsx'
import { rateFromPrice } from '#/features/accounting/item-price-history.ts'
import { formatInr } from '#/lib/format-inr.ts'
import {
  exactDiscountPercent,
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
import {
  VoucherColumnHead,
  useVoucherColumnWidths,
} from '#/features/accounting/components/voucher-column-head.tsx'
import { gridMinWidth } from '#/features/accounting/voucher-columns.ts'
import type { VoucherColumn } from '#/features/accounting/voucher-columns.ts'
import { AmountField } from '#/features/accounting/components/amount-field.tsx'
import { AMOUNT_MESSAGE, isValidAmount } from '#/lib/amount-schema.ts'
import { toastActionError } from '#/features/app-shell/form-error.ts'
import { requireVoucherLines } from '#/lib/form-validation.ts'
import { localCalendarDate } from '#/lib/calendar-date.ts'
import { cn } from '#/lib/utils.ts'
import {
  useItemsList,
  usePartiesList,
} from '#/features/masters/use-master-data.ts'
import { VoucherPreviewSheet } from '#/features/documents/components/voucher-preview-sheet.tsx'
import { useProductUpdatesPrompt } from '#/features/product-updates/use-product-updates-prompt.ts'
import type { VoucherPreviewTarget } from '#/features/documents/components/voucher-preview-sheet.tsx'
import { CreateItemDialog } from '#/features/inventory/components/create-item-dialog.tsx'
import { findItemByBarcode } from '#/features/inventory/barcode.ts'
import { CreatePartyDialog } from '#/features/parties/components/create-party-dialog.tsx'
import {
  RecentPartyChips,
  SupplyRegionBadge,
  useRecentParties,
} from '#/features/parties/components/recent-party-chips.tsx'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { PaymentReceived } from '#/features/sales/components/payment-received.tsx'
import {
  newPaymentDraft,
  paymentDraftInputs,
  paymentDraftsFrom,
  settlePaymentDrafts,
} from '#/features/sales/sale-payments.ts'
import type { ItemRecord } from '#/features/inventory/item-service.ts'
import type { PartyRecord } from '#/features/parties/party-service.ts'

type SalesVoucherProps = {
  mode: 'sales' | 'purchase'
  sourceDocumentId?: string
  /** A sales invoice to cancel and reissue with the changes made here. */
  editInvoiceId?: string
  /** A purchase bill to replace with the changes made here. */
  editBillId?: string
  /** A sale or purchase whose party and lines a new bill starts from. */
  copyId?: string
  sourceGrnId?: string
  gstr2bPrefill?: {
    supplierGstin?: string
    supplierBillNumber?: string
    billDate?: string
    taxableAmount?: string
  }
}

function lineGstAmount(
  line: { cgstAmount: string; sgstAmount: string; igstAmount: string },
  region: SupplyRegion,
) {
  if (region === 'local') {
    return Number(line.cgstAmount) + Number(line.sgstAmount)
  }
  return Number(line.igstAmount)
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
  const godownNames = godowns.map((entry) => entry.name)
  const seriesOptions = isSales ? salesSeriesOptions : purchaseSeriesOptions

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
  const createAttachment = useMutation(
    trpc.documents.uploadAttachment.mutationOptions(),
  )

  const parties = partiesQuery.data.filter((party) =>
    isSales
      ? party.partyType === 'customer' || party.partyType === 'both'
      : party.partyType === 'supplier' || party.partyType === 'both',
  )
  const items = itemsQuery.data
  const tracksImei = (itemId: string) =>
    Boolean(items.find((item) => item.id === itemId)?.tracksImei)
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

  const [series, setSeries] = React.useState<string>(seriesOptions[0])
  const [voucherNoPreview, setVoucherNoPreview] = React.useState('Auto')
  const [customInvoiceNumber, setCustomInvoiceNumber] = React.useState('')
  const [addingSeries, setAddingSeries] = React.useState(false)
  const [seriesDraft, setSeriesDraft] = React.useState('')
  const effectiveSeries = addingSeries ? seriesDraft.trim() : series
  const [voucherDate, setVoucherDate] = React.useState(
    localCalendarDate(),
  )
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
  const [paymentMode, setPaymentMode] = React.useState<'credit' | 'cash'>(
    'credit',
  )
  const [payments, setPayments] = React.useState(() => [
    newPaymentDraft('cash', ''),
  ])
  const takesPayment = isSales && paymentMode === 'credit'
  const [supplierBillNo, setSupplierBillNo] = React.useState('')
  const [dueDate, setDueDate] = React.useState('')
  const [poReference, setPoReference] = React.useState('')
  const [transportMode, setTransportMode] = React.useState('')
  const [vehicleNo, setVehicleNo] = React.useState('')
  const [lrNumber, setLrNumber] = React.useState('')
  const [challanRef, setChallanRef] = React.useState('')
  const [narration, setNarration] = React.useState('')
  const [freight, setFreight] = React.useState('0.00')
  const [packing, setPacking] = React.useState('0.00')
  const [roundOffInput, setRoundOffInput] = React.useState('0.00')
  const [roundOffMode, setRoundOffMode] = React.useState<RoundOffMode>('manual')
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
  const [attachmentFile, setAttachmentFile] = React.useState<File | null>(null)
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
  const activeRowIndexRef = React.useRef(0)
  // A new voucher opens with the cursor in the party field, as in Tally.
  const focusedOnOpenRef = React.useRef(false)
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
        formRef.current?.requestSubmit()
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
  const salesSeriesChoices = seriesQuery.data ?? [...salesSeriesOptions]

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
  const replacedBill = editBillId ? loadedBill : undefined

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
    if (copyId) {
      const partyOfCopy = parties.find(
        (entry) =>
          entry.id ===
          ('customerId' in replaced ? replaced.customerId : replaced.supplierId),
      )
      if (partyOfCopy?.paymentTermsDays) {
        setDueDate(dueDateFromTerms(voucherDate, partyOfCopy.paymentTermsDays))
      }
    } else {
      setDueDate(replaced.dueDate)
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
          uqc: uqcForUnit(line.unit),
          quantity: line.quantity,
          rate: line.rate,
          discountPercent: exactDiscountPercent(line),
          godownName: line.godownName ?? godown,
          // A handset is sold once, so a copy starts without its numbers.
          imeis: copyId ? [] : (line.imeis ?? []),
        }
      }),
      emptyVoucherLine(godown),
    ])
    setPrefillApplied(true)
  }, [
    loadedInvoice,
    loadedBill,
    items,
    companyState,
    godown,
    prefillApplied,
  ])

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
      setVoucherDate(draft.documentDate)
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
          discountPercent: '0',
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
  const [columnWidths, setColumnWidths] = useVoucherColumnWidths()
  const gridColumns: Array<{ column: VoucherColumn; label: string }> = [
    { column: 'item', label: 'Item' },
    { column: 'qty', label: 'Qty' },
    { column: 'unit', label: 'Unit' },
    { column: 'rate', label: 'Rate' },
    { column: 'disc', label: 'Disc%' },
  ]
  if (showsGst) {
    gridColumns.push(
      { column: 'taxable', label: 'Taxable' },
      { column: 'gst', label: region === 'local' ? 'GST' : 'IGST' },
    )
  }
  gridColumns.push({ column: 'total', label: 'Total' })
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

  function updateLine(key: string, patch: Partial<VoucherLineDraft>) {
    setLines((current) =>
      ensureTrailingEmptyRows(
        current.map((line) =>
          line.key === key ? { ...line, ...patch } : line,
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
    const colIndex = order.indexOf(column)
    if (colIndex < order.length - 1) {
      const next = document.querySelector<HTMLInputElement>(
        `[data-voucher-cell="${rowIndex}-${order[colIndex + 1]}"]`,
      )
      next?.focus()
      next?.select()
      return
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
    if (nextParty) {
      applyPartySupply(nextParty.stateCode)
      if (nextParty.paymentTermsDays > 0) {
        const due = new Date()
        due.setDate(due.getDate() + nextParty.paymentTermsDays)
        setDueDate(due.toISOString().slice(0, 10))
      }
    }
  }

  function applyCreatedParty(createdParty: PartyRecord) {
    selectParty(createdParty.id, createdParty)
  }

  function itemLineFields(item: ItemRecord) {
    const listRate = activePriceListId ? priceListRates[item.id] : undefined
    return {
      itemId: item.id,
      itemName: item.name,
      hsnCode: item.hsnCode,
      gstRate: item.gstRate,
      unit: item.baseUnit,
      uqc: uqcForUnit(item.baseUnit),
      rate: listRate ?? (isSales ? item.saleRate : item.purchaseRate),
      godownName: godown,
      imeis: [],
    }
  }

  function applyItemToLine(key: string, item: ItemRecord) {
    updateLine(key, itemLineFields(item))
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
    setLines(ensureTrailingEmptyRows(next))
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
        return current.map((line) =>
          line === existing
            ? { ...line, imeis, quantity: String(imeis.length) }
            : line,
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

  function selectUnit(key: string, unit: string) {
    updateLine(key, {
      unit,
      uqc: uqcForUnit(unit),
    })
  }

  function addLine() {
    setLines((current) => [...current, emptyVoucherLine(godown)])
  }

  function removeLine(key: string) {
    setLines((current) => {
      const next = current.filter((line) => line.key !== key)
      return next.length === 0
        ? createEmptyVoucherLines(1, godown)
        : ensureTrailingEmptyRows(next)
    })
  }

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!companyId || !company) {
      reportSaveError('Workspace is still loading. Try again in a moment.')
      return
    }
    if (!party) {
      reportSaveError(
        isSales
          ? 'Select a customer or add one from the lookup.'
          : 'Select a supplier or add one from the lookup.',
      )
      return
    }

    const filledLines = computedLines.filter((line) => line.itemId)
    if (!requireVoucherLines(filledLines)) return
    const unnumbered = filledLines.find(
      (line) =>
        tracksImei(line.itemId) &&
        (isSales
          ? Number(line.quantity) !== (line.imeis?.length ?? 0)
          : Number(line.quantity) < (line.imeis?.length ?? 0)),
    )
    if (unnumbered) {
      reportSaveError(
        isSales
          ? `${unnumbered.itemName}: enter IMEI numbers for every handset.`
          : `${unnumbered.itemName}: there are more IMEI numbers than handsets.`,
      )
      return
    }
    if (![freight, packing, roundOff, billDiscountInput].every(isValidAmount)) {
      reportSaveError(
        `Check Freight, Packing, Round off and Bill discount. ${AMOUNT_MESSAGE}.`,
      )
      return
    }
    if (takesPayment) {
      // The message is already under the payment lines.
      if (settlePaymentDrafts(totals.grandTotal, payments).error) {
        document.getElementById('sales-payment-0')?.focus()
        return
      }
    }
    if (!isSales && !supplierBillNo.trim()) {
      reportSaveError('Supplier bill no. is required')
      return
    }

    const companyStateCode = resolveStateCode(company.stateCode)
    if (!isValidStateCode(companyStateCode)) {
      reportSaveError(
        'Set a valid company state code in Company settings before posting.',
      )
      return
    }

    const resolvedPlaceOfSupply = resolvePlaceOfSupply({
      region,
      selectedPlaceOfSupply: placeOfSupply,
      partyStateCode: party.stateCode,
      companyStateCode,
    })
    if (!isValidStateCode(resolvedPlaceOfSupply)) {
      reportSaveError(
        isSales
          ? 'Select a place of supply or set the customer state.'
          : 'Select a place of supply or set the supplier state.',
      )
      return
    }

    const requiredLedgers = isSales
      ? ['sales', 'output_gst', 'customer_receivable', 'cash']
      : ['purchase', 'input_gst', 'supplier_payable', 'stock_in_hand']

    for (const key of requiredLedgers) {
      if (!ledgerBySystemKey[key]) {
        reportSaveError(`Missing ledger mapping: ${key}`)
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
        const gstPartyState = partyStateForRegion(
          region,
          resolvedPlaceOfSupply,
          companyStateCode,
        )
        if (!isValidStateCode(gstPartyState)) {
          reportSaveError(
            region === 'central'
              ? 'Inter-state (IGST) sale needs a place of supply outside your company state.'
              : 'Customer state is missing. Update the customer master or place of supply.',
          )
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
          poReference,
          transportMode,
          vehicleNo,
          lrNumber,
          challanRef,
          paymentMode,
          payments: takesPayment
            ? paymentDraftInputs(totals.grandTotal, payments)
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
          lines: filledLines.map((line) => ({
            itemId: line.itemId,
            description: line.itemName,
            quantity: line.quantity,
            unit: line.unit,
            rate: line.rate,
            gstRate: line.gstRate,
            discountPercent: line.discountPercent,
            godownName: line.godownName || godown,
            imeis: tracksImei(line.itemId) ? line.imeis : undefined,
          })),
        })
        trackEvent('sales_invoice_created')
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
        setVoucherNoPreview(invoice.invoiceNumber)
        setCustomInvoiceNumber('')
        await queryClient.invalidateQueries({
          queryKey: trpc.sales.list.pathKey(),
        })
        void queryClient.invalidateQueries({
          queryKey: trpc.payments.pathKey(),
        })
        setPreviewTarget({
          kind: 'sales',
          id: invoice.id,
          number: invoice.invoiceNumber,
        })
        setPreviewOpen(true)
        void askForProductUpdates()
      } else {
        if (editBillId && !prefillApplied) {
          reportSaveError('The bill to edit has not loaded yet.')
          return
        }
        const gstPartyState = partyStateForRegion(
          region,
          resolvedPlaceOfSupply,
          companyStateCode,
        )
        if (!isValidStateCode(gstPartyState)) {
          reportSaveError(
            region === 'central'
              ? 'Inter-state (IGST) purchase needs a supplier state outside your company state.'
              : 'Supplier state is missing. Update the supplier master.',
          )
          return
        }
        // The agreed due date stands unless the supplier or date changed.
        const keepsDueDate =
          replacedBill?.supplierId === party.id &&
          replacedBill.billDate === voucherDate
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
          dueDate: keepsDueDate
            ? replacedBill.dueDate
            : dueDateFromTerms(voucherDate, party.paymentTermsDays),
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
          lines: filledLines.map((line) => ({
            itemId: line.itemId,
            description: line.itemName,
            quantity: line.quantity,
            unit: line.unit,
            rate: line.rate,
            gstRate: line.gstRate,
            discountPercent: line.discountPercent,
            godownName: line.godownName || godown,
            imeis: tracksImei(line.itemId) ? line.imeis : undefined,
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
        if (attachmentFile) {
          const buffer = await attachmentFile.arrayBuffer()
          const bytes = new Uint8Array(buffer)
          let binary = ''
          for (const byte of bytes) {
            binary += String.fromCharCode(byte)
          }
          await createAttachment.mutateAsync({
            companyId,
            linkedDocumentType: 'purchase_bill',
            linkedDocumentId: bill.id,
            originalFilename: attachmentFile.name,
            contentType: attachmentFile.type || 'application/octet-stream',
            sizeBytes: attachmentFile.size,
            contentBase64: btoa(binary),
          })
          setAttachmentFile(null)
        }
        await queryClient.invalidateQueries({
          queryKey: trpc.purchases.list.pathKey(),
        })
        setPreviewTarget({
          kind: 'purchase',
          id: bill.id,
          number: bill.supplierBillNumber,
        })
        setPreviewOpen(true)
      }
      await queryClient.invalidateQueries({
        queryKey: trpc.inventory.pathKey(),
      })
    } catch (error) {
      reportSaveError(error, 'Save failed')
    }
  }

  const partyOptions = parties.map((entry) => ({
    value: entry.id,
    label: entry.name,
    keywords: `${entry.gstin ?? ''} ${entry.stateCode}`,
    description: `${entry.gstin ?? 'Unregistered'} · ${stateLabel(entry.stateCode)}`,
  }))

  const itemOptions = items.map((entry) => ({
    value: entry.id,
    label: entry.name,
    keywords: `${entry.hsnCode} ${entry.barcode ?? ''}`.trim(),
    description: `HSN ${entry.hsnCode} · ${entry.gstRate}% · ${entry.baseUnit}`,
  }))

  const saving = postSales.isPending || postPurchase.isPending

  const transportFilledCount = countFilled(
    poReference,
    challanRef,
    transportMode,
    vehicleNo,
    lrNumber,
  )
  const chargesFilledCount = countFilled(
    narration,
    freight !== '0.00' ? freight : '',
    packing !== '0.00' ? packing : '',
  )

  return (
    <WorkspacePage
      actions={
        <Button asChild variant="outline">
          <Link to={isSales ? '/app/sales' : '/app/purchases'}>
            Back to list
          </Link>
        </Button>
      }
      title={
        editInvoiceId
          ? 'Edit sales invoice'
          : editBillId
            ? 'Edit purchase bill'
            : isSales
            ? 'New sales invoice'
            : 'New purchase bill'
      }
    >
      <form
        className="flex flex-col gap-4 pb-[calc(5.75rem+env(safe-area-inset-bottom,0px))] sm:pb-24"
        onFocusCapture={stopAutoFocus}
        onPointerDownCapture={stopAutoFocus}
        onSubmit={handleSave}
        ref={formRef}
      >
        <div className="flex flex-col gap-4">
          <section className="flex flex-col gap-4 rounded-lg bg-card p-4 shadow-(--elevation-1)">
            {isSales ? (
              <div className="grid gap-4 lg:grid-cols-[minmax(0,16rem)_1fr] lg:items-start">
                <div className="flex min-w-0 flex-col gap-1.5 self-start">
                  <span className="text-xs text-muted-foreground">
                    Customer
                  </span>
                  <MasterLookup
                    createAction={{
                      label: 'Add new customer…',
                      onSelect: () => setPartyCreateOpen(true),
                    }}
                    emptyText="No contacts yet."
                    cellId="party"
                    onPicked={() => focusVoucherCell('0-item')}
                    onValueChange={selectParty}
                    options={partyOptions}
                    placeholder="Select customer"
                    searchPlaceholder="Search name / GSTIN"
                    title="Customer lookup"
                    value={partyId}
                  />
                  <RecentPartyChips
                    createLabel="Add new customer…"
                    onCreateNew={() => setPartyCreateOpen(true)}
                    onSelect={selectParty}
                    parties={parties}
                    recentIds={recentIds}
                    selectedId={partyId}
                  />
                  {party ? (
                    <div className="flex flex-col gap-1">
                      <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                        {party.gstin ? (
                          <span className="break-all font-mono">
                            {party.gstin}
                          </span>
                        ) : (
                          <span>Unregistered</span>
                        )}
                        <span className="break-words">
                          {stateLabel(placeOfSupply)}
                        </span>
                      </div>
                      {showsGst ? <SupplyRegionBadge region={region} /> : null}
                    </div>
                  ) : null}
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="flex flex-col gap-1.5">
                    <Label
                      className="text-xs font-normal text-muted-foreground"
                      htmlFor="vch-date"
                    >
                      Date
                    </Label>
                    <DatePicker
                      id="vch-date"
                      onChange={setVoucherDate}
                      required
                      value={voucherDate}
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs text-muted-foreground">
                      Payment
                    </span>
                    <Select
                      onValueChange={(value) => {
                        const nextMode = value as 'credit' | 'cash'
                        setPaymentMode(nextMode)
                        if (nextMode === 'cash') setDueDate('')
                      }}
                      value={paymentMode}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value="credit">Credit</SelectItem>
                          <SelectItem value="cash">Cash</SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </div>
                  {paymentMode === 'credit' ? (
                    <div className="flex flex-col gap-1.5">
                      <Label
                        className="text-xs font-normal text-muted-foreground"
                        htmlFor="sales-due-date"
                      >
                        Due date
                      </Label>
                      <DatePicker
                        id="sales-due-date"
                        onChange={setDueDate}
                        value={dueDate}
                      />
                    </div>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="grid gap-4 lg:grid-cols-[minmax(0,16rem)_1fr] lg:items-start">
                <div className="flex min-w-0 flex-col gap-1.5 self-start">
                  <span className="text-xs text-muted-foreground">
                    Supplier
                  </span>
                  <MasterLookup
                    createAction={{
                      label: 'Add new supplier…',
                      onSelect: () => setPartyCreateOpen(true),
                    }}
                    emptyText="No contacts yet."
                    cellId="party"
                    onPicked={() => focusVoucherCell('0-item')}
                    onValueChange={selectParty}
                    options={partyOptions}
                    placeholder="Select supplier"
                    searchPlaceholder="Search name / GSTIN"
                    title="Supplier lookup"
                    value={partyId}
                  />
                  <RecentPartyChips
                    createLabel="Add new supplier…"
                    onCreateNew={() => setPartyCreateOpen(true)}
                    onSelect={selectParty}
                    parties={parties}
                    recentIds={recentIds}
                    selectedId={partyId}
                  />
                  {party ? (
                    <div className="flex flex-col gap-1">
                      <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                        {party.gstin ? (
                          <span className="break-all font-mono">
                            {party.gstin}
                          </span>
                        ) : (
                          <span>Unregistered</span>
                        )}
                        <span className="break-words">
                          {stateLabel(placeOfSupply)}
                        </span>
                      </div>
                      {showsGst ? <SupplyRegionBadge region={region} /> : null}
                    </div>
                  ) : null}
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="flex flex-col gap-1.5">
                    <Label
                      className="text-xs font-normal text-muted-foreground"
                      htmlFor="vch-date"
                    >
                      Date
                    </Label>
                    <DatePicker
                      id="vch-date"
                      onChange={setVoucherDate}
                      required
                      value={voucherDate}
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs text-muted-foreground">
                      Voucher no.
                    </span>
                    <Badge className="w-fit font-mono" variant="outline">
                      {voucherNoPreview === 'Auto'
                        ? `${series} · auto`
                        : voucherNoPreview}
                    </Badge>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <Label
                      className="text-xs font-normal text-muted-foreground"
                      htmlFor="sup-bill"
                    >
                      Supplier bill no.
                    </Label>
                    <Input
                      id="sup-bill"
                      onChange={(event) =>
                        setSupplierBillNo(event.target.value)
                      }
                      required
                      value={supplierBillNo}
                    />
                  </div>
                </div>
              </div>
            )}
          </section>

          {isSales ? (
            <Collapsible className="group/collapsible" defaultOpen={false}>
              <CollapsibleTrigger asChild>
                <CollapsibleSectionTrigger title="Tax & billing" />
              </CollapsibleTrigger>
              <CollapsibleContent>
                <section className="grid gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs text-muted-foreground">
                      Series
                    </span>
                    <Select
                      onValueChange={(value) => {
                        if (value === NEW_SERIES) {
                          setAddingSeries(true)
                          return
                        }
                        setAddingSeries(false)
                        setSeries(value)
                      }}
                      value={addingSeries ? NEW_SERIES : series}
                    >
                      <SelectTrigger className="w-full">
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
                        onChange={(event) => setSeriesDraft(event.target.value)}
                        placeholder="EXP"
                        value={seriesDraft}
                      />
                    ) : null}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs text-muted-foreground">
                      Supply type
                    </span>
                    <Select
                      onValueChange={(value) =>
                        handleRegionChange(value as SupplyRegion)
                      }
                      value={region}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value="local">
                            Local (CGST + SGST)
                          </SelectItem>
                          <SelectItem value="central">IGST</SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs text-muted-foreground">
                      Place of supply
                    </span>
                    <Select
                      onValueChange={setPlaceOfSupply}
                      value={placeOfSupply}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {(isExportSupply(party?.stateCode)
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
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs text-muted-foreground">
                      Tax type
                    </span>
                    <Select
                      onValueChange={(value) => setTaxMode(value as TaxMode)}
                      value={taxMode}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value="exclusive">Exclusive</SelectItem>
                          <SelectItem value="inclusive">Inclusive</SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs text-muted-foreground">
                      Godown
                    </span>
                    <Select
                      onValueChange={handleHeaderGodownChange}
                      value={godown}
                    >
                      <SelectTrigger className="w-full">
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
                  <div className="flex flex-col justify-end gap-1.5">
                    <Label
                      className="text-xs font-normal text-muted-foreground"
                      htmlFor="invoice-no"
                    >
                      Invoice no.
                    </Label>
                    <Input
                      autoComplete="off"
                      className="font-mono"
                      id="invoice-no"
                      maxLength={16}
                      onChange={(event) =>
                        setCustomInvoiceNumber(event.target.value)
                      }
                      placeholder={`${effectiveSeries || 'Series'} · auto`}
                      value={customInvoiceNumber}
                    />
                  </div>
                </section>
              </CollapsibleContent>
            </Collapsible>
          ) : null}

          {!isSales ? (
            <Collapsible className="group/collapsible" defaultOpen={false}>
              <CollapsibleTrigger asChild>
                <CollapsibleSectionTrigger
                  filledCount={billIsReverseCharge ? 1 : undefined}
                  title="Bill options"
                />
              </CollapsibleTrigger>
              <CollapsibleContent>
                <section className="grid gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs text-muted-foreground">
                      Series
                    </span>
                    <Select onValueChange={setSeries} value={series}>
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {seriesOptions.map((entry) => (
                            <SelectItem key={entry} value={entry}>
                              {entry}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs text-muted-foreground">
                      Place of supply
                    </span>
                    <Select
                      onValueChange={setPlaceOfSupply}
                      value={placeOfSupply}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {indianStates.map((state) => (
                            <SelectItem key={state.code} value={state.code}>
                              {state.name} ({state.code})
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs text-muted-foreground">
                      Tax type
                    </span>
                    <Select
                      onValueChange={(value) => {
                        setReverseCharge(value === 'reverse_charge')
                        setTaxMode(
                          value === 'reverse_charge'
                            ? 'exclusive'
                            : (value as TaxMode),
                        )
                      }}
                      value={reverseCharge ? 'reverse_charge' : taxMode}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value="exclusive">Exclusive</SelectItem>
                          <SelectItem value="inclusive">Inclusive</SelectItem>
                          <SelectItem value="reverse_charge">
                            Reverse charge
                          </SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs text-muted-foreground">
                      Godown
                    </span>
                    <Select
                      onValueChange={handleHeaderGodownChange}
                      value={godown}
                    >
                      <SelectTrigger className="w-full">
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
                  {party?.priceListId ? (
                    <div className="flex flex-col gap-1 sm:col-span-2">
                      <span className="text-xs text-muted-foreground">
                        Price list
                      </span>
                      <p className="rounded-md bg-muted/40 px-2.5 py-2 text-xs text-muted-foreground">
                        Party price list — its rates fill in when you pick an
                        item
                      </p>
                    </div>
                  ) : null}
                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <Label
                      className="text-xs font-normal text-muted-foreground"
                      htmlFor="bill-attachment"
                    >
                      Bill attachment
                    </Label>
                    <Input
                      accept="image/*,.pdf"
                      id="bill-attachment"
                      onChange={(event) =>
                        setAttachmentFile(event.target.files?.[0] ?? null)
                      }
                      type="file"
                    />
                    {attachmentFile ? (
                      <p className="break-all text-xs text-muted-foreground">
                        {attachmentFile.name}
                      </p>
                    ) : null}
                  </div>
                </section>
              </CollapsibleContent>
            </Collapsible>
          ) : null}

          <Collapsible className="group/collapsible" defaultOpen={false}>
            <CollapsibleTrigger asChild>
              <CollapsibleSectionTrigger
                filledCount={transportFilledCount}
                title="Transport & references"
              />
            </CollapsibleTrigger>
            <CollapsibleContent>
              <section className="grid gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-3">
                <div className="flex flex-col gap-1.5">
                  <Label
                    className="text-xs font-normal text-muted-foreground"
                    htmlFor="po-ref"
                  >
                    PO / order ref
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
                    Challan ref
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
                    Transport
                  </Label>
                  <Input
                    id="transport-mode"
                    onChange={(event) => setTransportMode(event.target.value)}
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
                    LR / AWB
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

          <section className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-medium">Line items</h2>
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
                <Button onClick={addLine} size="sm" type="button">
                  <PlusIcon data-icon="inline-start" />
                  Add row
                </Button>
              </div>
            </div>
            {editId && loadedInvoice ? (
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
            <div
              className="overflow-x-auto rounded-md border border-border bg-card"
              data-voucher-grid
            >
              <Table
                style={{
                  minWidth: gridMinWidth(
                    columnWidths,
                    gridColumns.map(({ column }) => column),
                  ),
                }}
              >
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    {gridColumns.map(({ column, label }) => (
                      <VoucherColumnHead
                        column={column}
                        key={column}
                        label={label}
                        onWidthsChange={setColumnWidths}
                        widths={columnWidths}
                      />
                    ))}
                    <TableHead
                      data-voucher-col="actions"
                      // Takes the slack once the item column has a set width.
                      style={columnWidths.item ? { width: 'auto' } : undefined}
                    />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {computedLines.map((line, rowIndex) => (
                    <TableRow key={line.key}>
                      <TableCell data-voucher-col="item" data-voucher-grid-cell>
                        <div className="flex min-w-0 flex-col gap-0.5 py-1">
                          <MasterLookup
                            appearance="grid"
                            createAction={{
                              label: 'Add new item…',
                              onSelect: () => openItemCreate(line.key),
                            }}
                            emptyText="No items yet."
                            onFocus={() => {
                              activeRowIndexRef.current = rowIndex
                            }}
                            cellId={`${rowIndex}-item`}
                            onValueChange={(value) =>
                              selectItem(line.key, value)
                            }
                            onPicked={() =>
                              focusVoucherCell(`${rowIndex}-quantity`)
                            }
                            options={itemOptions}
                            placeholder="Select item"
                            searchPlaceholder="Search name / HSN / barcode"
                            title="Item lookup"
                            value={line.itemId}
                          />
                          {tracksImei(line.itemId) ? (
                            <Button
                              className="w-fit px-2"
                              onClick={() =>
                                setHandsetEntry({ lineKey: line.key })
                              }
                              size="xs"
                              type="button"
                              variant="link"
                            >
                              IMEI {line.imeis?.length ?? 0} of{' '}
                              {line.quantity || 0}
                            </Button>
                          ) : null}
                          {line.itemId && companyId ? (
                            <ItemPricesPopover
                              companyId={companyId}
                              itemId={line.itemId}
                              kind={isSales ? 'sales' : 'purchases'}
                              onPick={(price) =>
                                updateLine(line.key, {
                                  rate: rateFromPrice(
                                    price,
                                    taxMode,
                                    line.gstRate,
                                  ),
                                  discountPercent: price.discountPercent,
                                })
                              }
                              partyId={partyId}
                              unit={line.unit}
                            />
                          ) : null}
                          {line.hsnCode ? (
                            <span className="truncate px-2 font-mono text-[10px] text-muted-foreground">
                              HSN {line.hsnCode}
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell data-voucher-col="qty" data-voucher-grid-cell>
                        <Input
                          className="tabular-nums"
                          data-voucher-cell={`${rowIndex}-quantity`}
                          data-voucher-grid-control
                          variant="grid"
                          onChange={(event) =>
                            updateLine(line.key, {
                              quantity: event.target.value,
                            })
                          }
                          onFocus={() => {
                            activeRowIndexRef.current = rowIndex
                          }}
                          onKeyDown={(event) =>
                            handleGridKeyDown(event, rowIndex, 'quantity')
                          }
                          value={line.quantity}
                        />
                      </TableCell>
                      <TableCell data-voucher-col="unit" data-voucher-grid-cell>
                        {line.itemId ? (
                          <Select
                            onValueChange={(value) =>
                              selectUnit(line.key, value)
                            }
                            value={line.unit}
                          >
                            <SelectTrigger data-voucher-grid-control>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectGroup>
                                <SelectItem value={line.unit}>
                                  {line.unit}
                                </SelectItem>
                              </SelectGroup>
                            </SelectContent>
                          </Select>
                        ) : (
                          <span className="block px-2 text-muted-foreground">
                            —
                          </span>
                        )}
                      </TableCell>
                      <TableCell data-voucher-col="rate" data-voucher-grid-cell>
                        <Input
                          className="tabular-nums"
                          data-voucher-cell={`${rowIndex}-rate`}
                          data-voucher-grid-control
                          variant="grid"
                          onChange={(event) =>
                            updateLine(line.key, { rate: event.target.value })
                          }
                          onFocus={() => {
                            activeRowIndexRef.current = rowIndex
                          }}
                          onKeyDown={(event) =>
                            handleGridKeyDown(event, rowIndex, 'rate')
                          }
                          value={line.rate}
                        />
                      </TableCell>
                      <TableCell data-voucher-col="disc" data-voucher-grid-cell>
                        <Input
                          className="tabular-nums"
                          data-voucher-cell={`${rowIndex}-discountPercent`}
                          data-voucher-grid-control
                          variant="grid"
                          onChange={(event) =>
                            updateLine(line.key, {
                              discountPercent: event.target.value,
                            })
                          }
                          onFocus={() => {
                            activeRowIndexRef.current = rowIndex
                          }}
                          onKeyDown={(event) =>
                            handleGridKeyDown(
                              event,
                              rowIndex,
                              'discountPercent',
                            )
                          }
                          value={line.discountPercent}
                        />
                      </TableCell>
                      {showsGst ? (
                        <TableCell
                          className="text-sm tabular-nums"
                          data-voucher-col="taxable"
                        >
                          {formatInr(line.taxableAmount)}
                        </TableCell>
                      ) : null}
                      {showsGst ? (
                        <TableCell
                          className="text-sm tabular-nums"
                          data-voucher-col="gst"
                        >
                          {formatInr(lineGstAmount(line, region))}
                        </TableCell>
                      ) : null}
                      <TableCell
                        className="text-sm font-medium tabular-nums"
                        data-voucher-col="total"
                      >
                        {formatInr(
                          billIsReverseCharge
                            ? line.taxableAmount
                            : line.lineTotal,
                        )}
                      </TableCell>
                      <TableCell data-voucher-col="actions">
                        <Button
                          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                          onClick={() => removeLine(line.key)}
                          size="icon-sm"
                          type="button"
                          variant="ghost"
                        >
                          <Trash2Icon />
                          <span className="sr-only">Remove row</span>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </section>

          <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start">
            <Collapsible
              className="group/collapsible min-w-0"
              defaultOpen={false}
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
                      Narration
                    </Label>
                    <Textarea
                      id="narration"
                      onChange={(event) => setNarration(event.target.value)}
                      placeholder="Optional notes"
                      rows={2}
                      value={narration}
                    />
                  </div>
                </section>
              </CollapsibleContent>
            </Collapsible>

            <div className="flex flex-col gap-2 rounded-lg bg-card p-4 text-sm shadow-(--elevation-1) sm:ml-auto sm:w-full sm:max-w-sm">
              <div className="flex flex-col gap-0.5">
                <h2 className="text-sm font-medium">
                  {showsGst ? 'GST summary' : 'Bill summary'}
                </h2>
                {showsGst ? (
                  <p className="text-xs text-muted-foreground">
                    {region === 'local' ? 'CGST + SGST' : 'IGST'}
                  </p>
                ) : null}
              </div>
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">Total quantity</span>
                  <span className="text-right tabular-nums">
                    {formatTotalQuantity(lines)}
                  </span>
                </div>
                {beforeGst && Number(billDiscount) > 0 ? (
                  <>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-muted-foreground">Subtotal</span>
                      <span className="tabular-nums">
                        {formatInr(fullTotals.taxableAmount)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-muted-foreground">Discount</span>
                      <span className="tabular-nums">
                        −{formatInr(billDiscount)}
                      </span>
                    </div>
                  </>
                ) : null}
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground">
                    {showsGst ? 'Taxable' : 'Subtotal'}
                  </span>
                  <span className="font-medium tabular-nums">
                    {formatInr(totals.taxableAmount)}
                  </span>
                </div>
                {!showsGst ? null : region === 'local' ? (
                  <>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-muted-foreground">
                        {billIsReverseCharge ? 'CGST (reverse charge)' : 'CGST'}
                      </span>
                      <span className="tabular-nums">
                        {formatInr(totals.cgstAmount)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-muted-foreground">
                        {billIsReverseCharge ? 'SGST (reverse charge)' : 'SGST'}
                      </span>
                      <span className="tabular-nums">
                        {formatInr(totals.sgstAmount)}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">
                      {billIsReverseCharge ? 'IGST (reverse charge)' : 'IGST'}
                    </span>
                    <span className="tabular-nums">
                      {formatInr(totals.igstAmount)}
                    </span>
                  </div>
                )}
                {[
                  { label: 'Freight', amount: freight },
                  { label: 'Packing', amount: packing },
                ]
                  .filter(({ amount }) => Number(amount))
                  .map(({ label, amount }) => (
                    <div
                      className="flex items-center justify-between gap-3"
                      key={label}
                    >
                      <span className="text-muted-foreground">{label}</span>
                      <span className="tabular-nums">{formatInr(amount)}</span>
                    </div>
                  ))}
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
                      value={roundOffMode === 'manual' ? '' : roundOffMode}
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
                  label="Round off"
                  onValueChange={(next) => {
                    setRoundOffMode('manual')
                    setRoundOffInput(next)
                  }}
                  value={roundOff}
                />
                <AmountField
                  id="bill-discount"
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
                {Number(totals.billDiscountAmount) > 0 ? (
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">Discount</span>
                    <span className="tabular-nums">
                      −{formatInr(totals.billDiscountAmount)}
                    </span>
                  </div>
                ) : null}
                <div className="flex items-center justify-between gap-3 border-t pt-3 text-base">
                  <span className="font-medium">Grand total</span>
                  <span
                    className={cn(
                      'font-semibold tabular-nums',
                      isSales ? 'text-money-in' : 'text-money-out',
                    )}
                  >
                    {formatInr(totals.grandTotal)}
                  </span>
                </div>
                {takesPayment ? (
                  <PaymentReceived
                    drafts={payments}
                    onChange={setPayments}
                    total={totals.grandTotal}
                  />
                ) : null}
              </div>
            </div>
          </section>
        </div>

        <div
          className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur supports-[backdrop-filter]:bg-background/80 print:hidden md:right-2 md:left-[var(--sidebar-width)] md:transition-[left] md:duration-200 md:ease-linear group-has-data-[state=collapsed]/sidebar-wrapper:md:left-[var(--sidebar-width-icon)]"
          data-ui="chrome"
        >
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-end sm:gap-4">
            <div className="flex items-center justify-between gap-4 rounded-lg bg-muted/50 px-3 py-2 sm:hidden">
              {showsGst ? (
                <>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs text-muted-foreground">
                      Taxable
                    </span>
                    <span className="text-sm font-medium tabular-nums">
                      {formatInr(totals.taxableAmount)}
                    </span>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs text-muted-foreground">
                      {billIsReverseCharge ? 'GST (RCM)' : 'GST'}
                    </span>
                    <span className="text-sm font-medium tabular-nums">
                      {formatInr(
                        region === 'local'
                          ? Number(totals.cgstAmount) +
                              Number(totals.sgstAmount)
                          : Number(totals.igstAmount),
                      )}
                    </span>
                  </div>
                </>
              ) : null}
              <div className="ml-auto flex flex-col items-end gap-0.5">
                <span className="text-xs text-muted-foreground">Total</span>
                <span className="text-sm font-semibold tabular-nums">
                  {formatInr(totals.grandTotal)}
                </span>
              </div>
            </div>
            <div className="hidden flex-col items-end gap-0.5 sm:flex">
              <span className="text-xs text-muted-foreground">Grand total</span>
              <span
                className={cn(
                  'text-lg font-semibold tabular-nums',
                  isSales ? 'text-money-in' : 'text-money-out',
                )}
              >
                {formatInr(totals.grandTotal)}
              </span>
            </div>
            <Button
              className="w-full sm:w-auto"
              disabled={saving}
              type="submit"
            >
              {saving ? 'Saving…' : 'Save bill'}
            </Button>
          </div>
        </div>
      </form>

      <VoucherPreviewSheet
        onCreateAnother={onCreateAnother}
        onOpenChange={setPreviewOpen}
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
    </WorkspacePage>
  )
}
