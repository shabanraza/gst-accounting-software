import { hsnProblem } from '#/features/inventory/bulk-items-service.ts'
import { normalizeBarcode } from '#/features/inventory/barcode.ts'

import type { ItemRecord } from '#/features/inventory/item-service.ts'

/** Saved when a business without GST leaves the HSN code out. */
const NO_HSN = '0000'

export type ItemFormValues = {
  name: string
  alias: string
  barcode: string
  itemGroup: string
  hsnCode: string
  gstRate: string
  baseUnit: string
  /** Empty for none. */
  alternateUnit: string
  conversionFactor: string
  saleRate: string
  saleRateInclusive: boolean
  purchaseRate: string
  saleDiscountPercent: string
  mrp: string
  wholesaleRate: string
  wholesaleMinQuantity: string
  reorderLevel: string
  location: string
  description: string
  isService: boolean
  tracksImei: boolean
  openingQuantity: string
  openingRate: string
}

/** A zero that was never typed shows as an empty field. */
const blankZero = (value: string | undefined) =>
  Number(value ?? 0) > 0 ? (value ?? '') : ''

export function newItemForm(
  items: Array<ItemRecord>,
  preset: { name?: string } = {},
): ItemFormValues {
  // A shop mostly adds more of the same kind, so start from the last item.
  const last = items
    .filter((item) => item.tracksInventory)
    .reduce<ItemRecord | undefined>(
      (newest, item) =>
        !newest || item.createdAt > newest.createdAt ? item : newest,
      undefined,
    )
  return {
    name: preset.name ?? '',
    alias: '',
    barcode: '',
    itemGroup: last?.itemGroup || 'General',
    hsnCode: '',
    gstRate: last?.gstRate ?? '18.00',
    baseUnit: last?.baseUnit ?? 'Nos',
    alternateUnit: '',
    conversionFactor: '',
    saleRate: '',
    saleRateInclusive: last?.saleRateInclusive ?? false,
    purchaseRate: '',
    saleDiscountPercent: '',
    mrp: '',
    wholesaleRate: '',
    wholesaleMinQuantity: '',
    reorderLevel: '',
    location: '',
    description: '',
    isService: false,
    tracksImei: last?.tracksImei ?? false,
    openingQuantity: '',
    openingRate: '',
  }
}

export function itemToForm(item: ItemRecord): ItemFormValues {
  return {
    name: item.name,
    alias: item.alias,
    barcode: item.barcode ?? '',
    itemGroup: item.itemGroup,
    hsnCode: item.hsnCode === NO_HSN ? '' : item.hsnCode,
    gstRate: item.gstRate,
    baseUnit: item.baseUnit,
    alternateUnit: item.alternateUnit,
    conversionFactor: item.alternateUnit ? item.conversionFactor : '',
    saleRate: blankZero(item.saleRate),
    saleRateInclusive: item.saleRateInclusive ?? false,
    purchaseRate: blankZero(item.purchaseRate),
    saleDiscountPercent: blankZero(item.saleDiscountPercent),
    mrp: blankZero(item.mrp),
    wholesaleRate: blankZero(item.wholesaleRate),
    wholesaleMinQuantity: blankZero(item.wholesaleMinQuantity),
    reorderLevel: blankZero(item.reorderLevel),
    location: item.location ?? '',
    description: item.description ?? '',
    isService: !item.tracksInventory,
    tracksImei: item.tracksImei ?? false,
    openingQuantity: '',
    openingRate: '',
  }
}

/** The fields as the server stores them. */
export function itemFormToInput(form: ItemFormValues) {
  const tracksInventory = !form.isService
  return {
    name: form.name.trim(),
    alias: form.alias.trim(),
    barcode: form.barcode.trim(),
    itemGroup: form.itemGroup,
    hsnCode: form.hsnCode.trim() || NO_HSN,
    gstRate: form.gstRate,
    baseUnit: form.baseUnit,
    alternateUnit: form.alternateUnit,
    conversionFactor: form.alternateUnit ? form.conversionFactor.trim() : '1',
    saleRate: form.saleRate.trim() || '0.00',
    saleRateInclusive: form.saleRateInclusive,
    purchaseRate: form.purchaseRate.trim() || '0.00',
    saleDiscountPercent: form.saleDiscountPercent.trim() || '0',
    mrp: form.mrp.trim() || '0.00',
    wholesaleRate: form.wholesaleRate.trim() || '0.00',
    wholesaleMinQuantity: form.wholesaleMinQuantity.trim() || '0',
    reorderLevel: tracksInventory ? form.reorderLevel.trim() || '0' : '0',
    location: tracksInventory ? form.location.trim() : '',
    description: form.description.trim(),
    tracksInventory,
    tracksImei: tracksInventory && form.tracksImei,
  }
}

const money = (value: string) =>
  !value.trim() || /^\d{1,12}(\.\d{1,2})?$/.test(value.trim())
    ? null
    : 'Use numbers only, like 250 or 250.50'

const quantity = (value: string) =>
  !value.trim() || /^\d{1,9}(\.\d{1,3})?$/.test(value.trim())
    ? null
    : 'Use a number, like 5 or 2.5'

/** What is wrong with each field, by field id, in the order they are shown. */
export function itemFormProblems(
  form: ItemFormValues,
  context: {
    items: Array<ItemRecord>
    itemId?: string
    /** A business registered for GST has to print the code. */
    needsHsn: boolean
  },
): Record<string, string | null> {
  const others = context.items.filter((item) => item.id !== context.itemId)
  const name = form.name.trim().replace(/\s+/g, ' ').toLowerCase()
  const barcode = normalizeBarcode(form.barcode)
  const barcodeOwner = barcode
    ? others.find((item) => item.barcode === barcode)
    : undefined
  const wholesale = Number(form.wholesaleRate) > 0

  return {
    'item-name': !name
      ? 'Enter the item name'
      : others.some((item) => item.name.toLowerCase() === name)
        ? 'An item with this name already exists'
        : null,
    'item-sale': money(form.saleRate),
    'item-pur': money(form.purchaseRate),
    'item-hsn':
      hsnProblem(form.hsnCode, context.needsHsn)?.replace(
        'HSN',
        form.isService ? 'SAC' : 'HSN',
      ) ?? null,
    'item-open': form.isService ? null : quantity(form.openingQuantity),
    'item-open-rate': form.isService ? null : money(form.openingRate),
    'item-mrp': money(form.mrp),
    'item-discount': /^(100(\.0{1,2})?|\d{0,2}(\.\d{1,2})?)$/.test(
      form.saleDiscountPercent.trim(),
    )
      ? null
      : 'Enter a percentage from 0 to 100',
    'item-wholesale': money(form.wholesaleRate),
    'item-wholesale-min':
      quantity(form.wholesaleMinQuantity) ??
      (wholesale && !(Number(form.wholesaleMinQuantity) > 0)
        ? 'Enter the quantity it starts from'
        : null),
    'item-reorder': form.isService ? null : quantity(form.reorderLevel),
    'item-conv': !form.alternateUnit
      ? null
      : Number(form.conversionFactor) > 0
        ? quantity(form.conversionFactor)
        : `Enter how many ${form.baseUnit} are in one ${form.alternateUnit}`,
    'item-barcode':
      barcode === null
        ? 'Check the barcode: 12 or 13 digits'
        : barcodeOwner
          ? `Already used by ${barcodeOwner.name}`
          : null,
  }
}
