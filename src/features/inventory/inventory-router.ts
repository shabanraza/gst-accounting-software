import {
  batchBalances,
  splitAcrossBatches,
} from '#/features/inventory/batch-stock.ts'
import { z } from 'zod'

import { imeisSchema } from '#/features/inventory/imei.ts'
import {
  ImeiError,
  correctHandset,
  handsetGaps,
  numberHandsets,
} from '#/features/inventory/item-unit-service.ts'
import type {
  ItemUnitRecord,
  ItemUnitRepository,
} from '#/features/inventory/item-unit-service.ts'
import type { PurchaseBillRepository } from '#/features/purchases/purchase-bill-service.ts'
import type { SalesInvoiceRepository } from '#/features/sales/sales-invoice-service.ts'
import {
  diffFields,
  recordMasterEvent,
} from '#/features/audit/audit-service.ts'
import {
  bulkDeleteItems,
  bulkItemFields,
  bulkUpdateItems,
  setItemsActive,
} from '#/features/inventory/bulk-items-service.ts'
import { createItemWithOpening } from '#/features/inventory/create-item-with-opening.ts'
import {
  DEFAULT_GODOWN_NAME,
  createGodown,
  deleteGodown,
  listGodownsByCompany,
  setDefaultGodown,
  updateGodown,
} from '#/features/inventory/godown-service.ts'
import {
  assignMissingBarcodes,
  createItem,
  deleteItem,
  listItemsByCompany,
  updateItem,
  ItemNotFoundError,
} from '#/features/inventory/item-service.ts'
import {
  createPriceList,
  listPriceListItems,
  listPriceListsByCompany,
  resolveItemRateForVoucher,
  setPriceListItemRate,
} from '#/features/inventory/price-list-service.ts'
import { needsRestock } from '#/features/inventory/low-stock.ts'
import {
  cancelManufacture,
  listManufactures,
  postManufacture,
} from '#/features/inventory/manufacturing-service.ts'
import { foldGodownStock } from '#/features/inventory/godown-stock-service.ts'
import {
  postGodownTransfer,
  postStockAdjustment,
} from '#/features/inventory/stock-journal-service.ts'
import { buildStockLedger } from '#/features/inventory/stock-ledger-service.ts'
import {
  getCurrentStock,
  recordStockMovements,
} from '#/features/inventory/stock-movement-service.ts'
import { averageRate } from '#/features/inventory/stock-valuation-service.ts'
import { capabilityProcedure } from '#/integrations/trpc/company-procedures.ts'
import { unsignedNumberSchema } from '#/lib/amount-schema.ts'
import { quantitySchema } from '#/lib/quantity-schema.ts'

import type { TRPCRouterRecord } from '@trpc/server'
import type { LedgerAccountRepository } from '#/features/accounting/chart-of-accounts.ts'
import type { PostingTransaction } from '#/features/accounting/posting-transaction.ts'
import type { AuditLogRepository } from '#/features/audit/audit-service.ts'
import type { FinancialYearRepository } from '#/features/companies/financial-year-service.ts'
import type { GodownRepository } from '#/features/inventory/godown-service.ts'
import type {
  DeleteItemDependencies,
  ItemRecord,
  ItemRepository,
} from '#/features/inventory/item-service.ts'
import type {
  PriceListItemRepository,
  PriceListRepository,
} from '#/features/inventory/price-list-service.ts'
import type {
  StockBalanceRepository,
  StockMovementRepository,
} from '#/features/inventory/stock-movement-service.ts'

const createItemInputSchema = z.object({
  companyId: z.string().uuid(),
  name: z.string().min(1),
  alias: z.string().optional(),
  barcode: z.string().optional(),
  itemGroup: z.string().optional(),
  hsnCode: z.string().min(1),
  gstRate: z.string().min(1),
  baseUnit: z.string().min(1),
  alternateUnit: z.string().optional(),
  conversionFactor: unsignedNumberSchema.optional(),
  mrp: unsignedNumberSchema.optional(),
  reorderLevel: quantitySchema.optional(),
  purchaseRate: unsignedNumberSchema.min(1),
  saleRate: unsignedNumberSchema.min(1),
  tracksInventory: z.boolean(),
  tracksImei: z.boolean().optional(),
  tracksBatch: z.boolean().optional(),
  saleRateInclusive: z.boolean().optional(),
  wholesaleRate: unsignedNumberSchema.optional(),
  wholesaleMinQuantity: quantitySchema.optional(),
  saleDiscountPercent: unsignedNumberSchema.optional(),
  location: z.string().max(120).optional(),
  description: z.string().max(1000).optional(),
  isActive: z.boolean().optional(),
})

const itemIdsSchema = z.array(z.string().uuid()).min(1).max(1000)

const bulkUpdateInputSchema = z.object({
  companyId: z.string().uuid(),
  changes: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        patch: z.partialRecord(z.enum(bulkItemFields), z.string()),
      }),
    )
    .min(1)
    .max(1000),
})

const createItemWithOpeningInputSchema = createItemInputSchema.extend({
  openingQuantity: quantitySchema.nullable().optional(),
  openingOccurredOn: z.string().date().optional(),
  openingRate: unsignedNumberSchema.optional(),
  openingGodown: z.string().optional(),
  openingImeis: imeisSchema,
})

const itemIdInputSchema = z.object({
  companyId: z.string().uuid(),
  itemId: z.string().uuid(),
})

const numberStockInputSchema = itemIdInputSchema.extend({
  godowns: z
    .array(z.object({ godownName: z.string(), imeis: imeisSchema }))
    .max(100)
    .transform((rows) =>
      rows.map((row) => ({ ...row, imeis: row.imeis ?? [] })),
    ),
})

const updateItemInputSchema = createItemInputSchema.extend({
  itemId: z.string().uuid(),
})

const assignBarcodesInputSchema = z.object({
  companyId: z.string().uuid(),
  itemIds: z.array(z.string().uuid()).min(1).max(500),
})

const stockMovementInputSchema = z.object({
  companyId: z.string().uuid(),
  itemId: z.string().uuid(),
  movementType: z.enum([
    'opening',
    'purchase_in',
    'sale_out',
    'purchase_return_out',
    'sales_return_in',
    'adjustment',
  ]),
  quantity: z.string().min(1),
  unit: z.string().min(1),
  referenceType: z.string().min(1),
  referenceId: z.string().min(1),
  occurredOn: z.string().min(1),
})

const stockBalanceInputSchema = z.object({
  companyId: z.string().uuid(),
  itemId: z.string().uuid(),
})

const stockJournalLinesSchema = z
  .array(
    z.object({
      itemId: z.string().uuid(),
      quantity: z.string().min(1),
    }),
  )
  .min(1)
  .max(200)

const stockAdjustmentInputSchema = z.object({
  companyId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  godownName: z.string().min(1),
  reason: z.enum(['physical_count', 'damage', 'shrinkage', 'other']),
  narration: z.string().max(500).optional(),
  lines: stockJournalLinesSchema,
})

const godownTransferInputSchema = z.object({
  companyId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  fromGodown: z.string().min(1),
  toGodown: z.string().min(1),
  lines: stockJournalLinesSchema,
})

const manufactureInputSchema = z.object({
  companyId: z.string().uuid(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  itemId: z.string().uuid(),
  quantity: z.string().min(1).max(20),
  materials: stockJournalLinesSchema,
  otherCost: z.string().max(20).optional(),
  batchNo: z.string().trim().max(60).optional(),
  expiryDate: z
    .union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)])
    .optional(),
})

const listByCompanyInputSchema = z.object({
  companyId: z.string().uuid(),
})

const createGodownInputSchema = z.object({
  companyId: z.string().uuid(),
  name: z.string().min(1),
  isDefault: z.boolean().optional(),
})

const updateGodownInputSchema = z.object({
  companyId: z.string().uuid(),
  godownId: z.string().uuid(),
  name: z.string().min(1),
})

const godownIdInputSchema = z.object({
  companyId: z.string().uuid(),
  godownId: z.string().uuid(),
})

const createPriceListInputSchema = z.object({
  companyId: z.string().uuid(),
  name: z.string().min(1),
})

const listPriceListItemsInputSchema = z.object({
  companyId: z.string().uuid(),
  priceListId: z.string().uuid(),
})

const setPriceListItemRateInputSchema = z.object({
  companyId: z.string().uuid(),
  priceListId: z.string().uuid(),
  itemId: z.string().uuid(),
  rate: z.string().min(1),
})

const resolveItemRateInputSchema = z.object({
  companyId: z.string().uuid(),
  priceListId: z.string().uuid().nullable().optional(),
  itemId: z.string().uuid(),
  mode: z.enum(['sales', 'purchase']),
  saleRate: z.string().min(1),
  purchaseRate: z.string().min(1),
})

async function assertPriceListForCompany(
  priceListRepository: PriceListRepository,
  companyId: string,
  priceListId: string,
) {
  const lists = await listPriceListsByCompany(priceListRepository, companyId)
  if (!lists.some((list) => list.id === priceListId)) {
    throw new Error('Price list not found for company')
  }
}

const auditedItemFields = [
  'name',
  'alias',
  'barcode',
  'itemGroup',
  'hsnCode',
  'gstRate',
  'baseUnit',
  'alternateUnit',
  'conversionFactor',
  'mrp',
  'reorderLevel',
  'purchaseRate',
  'saleRate',
  'tracksInventory',
  'saleRateInclusive',
  'wholesaleRate',
  'wholesaleMinQuantity',
  'saleDiscountPercent',
  'location',
  'description',
  'isActive',
] as const satisfies ReadonlyArray<keyof ItemRecord>

export const createInventoryRouter = (
  itemRepository: ItemRepository,
  stockStore: StockMovementRepository & StockBalanceRepository,
  godownRepository: GodownRepository,
  priceListRepository: PriceListRepository & PriceListItemRepository,
  ledgerAccountRepository: LedgerAccountRepository,
  postingTransaction: PostingTransaction,
  financialYearRepository: FinancialYearRepository,
  audit: AuditLogRepository,
  recurringInvoices?: DeleteItemDependencies['recurring'],
  handsets?: {
    units: ItemUnitRepository
    invoices: Pick<SalesInvoiceRepository, 'findById'>
    bills: Pick<PurchaseBillRepository, 'findById'>
  },
) => {
  async function gapsFor(item: ItemRecord, units: Array<ItemUnitRecord>) {
    const [movements, godowns] = await Promise.all([
      stockStore.listByCompanyId(item.companyId),
      listGodownsByCompany(godownRepository, item.companyId),
    ])
    const defaultGodownName =
      (godowns.find((godown) => godown.isDefault) ?? godowns.at(0))?.name ??
      DEFAULT_GODOWN_NAME
    return handsetGaps(
      foldGodownStock(
        movements.filter((movement) => movement.itemId === item.id),
        defaultGodownName,
      ),
      units.filter((unit) => unit.itemId === item.id),
      defaultGodownName,
    )
  }

  return {
    listGodowns: capabilityProcedure('view')
      .input(listByCompanyInputSchema)
      .query(({ input }) => {
        return listGodownsByCompany(godownRepository, input.companyId)
      }),
    createGodown: capabilityProcedure('manage_inventory')
      .input(createGodownInputSchema)
      .mutation(async ({ ctx, input }) => {
        const godown = await createGodown(godownRepository, input)
        await recordMasterEvent(audit, {
          companyId: godown.companyId,
          actorUserId: ctx.userId,
          action: 'godown.created',
          entityType: 'godown',
          entityId: godown.id,
          label: godown.name,
        })
        return godown
      }),
    updateGodown: capabilityProcedure('manage_inventory')
      .input(updateGodownInputSchema)
      .mutation(async ({ ctx, input }) => {
        const before = await godownRepository.findById(input.godownId)
        const godown = await updateGodown(godownRepository, input)
        if (before) {
          await recordMasterEvent(audit, {
            companyId: godown.companyId,
            actorUserId: ctx.userId,
            action: 'godown.updated',
            entityType: 'godown',
            entityId: godown.id,
            label: godown.name,
            changes: diffFields(before, godown, ['name']),
          })
        }
        return godown
      }),
    deleteGodown: capabilityProcedure('manage_inventory')
      .input(godownIdInputSchema)
      .mutation(({ input }) => {
        return deleteGodown(
          godownRepository,
          input.companyId,
          input.godownId,
          stockStore,
        )
      }),
    setDefaultGodown: capabilityProcedure('manage_inventory')
      .input(godownIdInputSchema)
      .mutation(({ input }) => {
        return setDefaultGodown(
          godownRepository,
          input.companyId,
          input.godownId,
        )
      }),
    listPriceLists: capabilityProcedure('view')
      .input(listByCompanyInputSchema)
      .query(({ input }) => {
        return listPriceListsByCompany(priceListRepository, input.companyId)
      }),
    createPriceList: capabilityProcedure('manage_masters')
      .input(createPriceListInputSchema)
      .mutation(({ input }) => {
        return createPriceList(priceListRepository, input)
      }),
    listPriceListItems: capabilityProcedure('view')
      .input(listPriceListItemsInputSchema)
      .query(async ({ input }) => {
        await assertPriceListForCompany(
          priceListRepository,
          input.companyId,
          input.priceListId,
        )
        return listPriceListItems(priceListRepository, input.priceListId)
      }),
    setPriceListItemRate: capabilityProcedure('manage_masters')
      .input(setPriceListItemRateInputSchema)
      .mutation(async ({ input }) => {
        await assertPriceListForCompany(
          priceListRepository,
          input.companyId,
          input.priceListId,
        )
        return setPriceListItemRate(priceListRepository, {
          priceListId: input.priceListId,
          itemId: input.itemId,
          rate: input.rate,
        })
      }),
    resolveItemRate: capabilityProcedure('view')
      .input(resolveItemRateInputSchema)
      .query(async ({ input }) => {
        if (input.priceListId) {
          await assertPriceListForCompany(
            priceListRepository,
            input.companyId,
            input.priceListId,
          )
        }
        return resolveItemRateForVoucher(priceListRepository, input)
      }),
    listItems: capabilityProcedure('view')
      .input(listByCompanyInputSchema)
      .query(({ input }) => {
        return listItemsByCompany(itemRepository, input.companyId)
      }),
    createItem: capabilityProcedure('manage_inventory')
      .input(createItemInputSchema)
      .mutation(async ({ ctx, input }) => {
        const item = await createItem(itemRepository, input)
        await recordMasterEvent(audit, {
          companyId: item.companyId,
          actorUserId: ctx.userId,
          action: 'item.created',
          entityType: 'item',
          entityId: item.id,
          label: item.name,
        })
        return item
      }),
    createItemWithOpening: capabilityProcedure('manage_inventory')
      .input(createItemWithOpeningInputSchema)
      .mutation(({ ctx, input }) => {
        return postingTransaction(async (tx) => {
          const result = await createItemWithOpening(
            {
              items: tx.items,
              stock: tx.stock,
              posting: tx.posting,
              ledgers: ledgerAccountRepository,
              units: tx.units,
            },
            input,
          )
          const { item, openingMovement } = result
          const event = {
            companyId: item.companyId,
            actorUserId: ctx.userId,
            entityType: 'item',
            entityId: item.id,
            label: item.name,
          }
          await recordMasterEvent(tx.audit, {
            ...event,
            action: 'item.created',
          })
          if (openingMovement) {
            await recordMasterEvent(tx.audit, {
              ...event,
              action: 'opening_stock.posted',
              details: {
                quantity: openingMovement.quantity,
                unit: openingMovement.unit,
                amount: openingMovement.value,
              },
            })
          }
          return result
        })
      }),
    updateItem: capabilityProcedure('manage_inventory')
      .input(updateItemInputSchema)
      .mutation(async ({ ctx, input }) => {
        const before = await itemRepository.findById(input.itemId)
        const stockOnHand = await getCurrentStock(
          stockStore,
          input.companyId,
          input.itemId,
        )
        const item = await updateItem(itemRepository, input, {
          hasStock: Number(stockOnHand) !== 0,
          hasBatchStock: batchBalances(
            await stockStore.listByItemIds(input.companyId, [input.itemId]),
          ).some((batch) => batch.batchNo && Number(batch.quantity) !== 0),
        })
        if (before) {
          await recordMasterEvent(audit, {
            companyId: item.companyId,
            actorUserId: ctx.userId,
            action: 'item.updated',
            entityType: 'item',
            entityId: item.id,
            label: item.name,
            changes: diffFields(before, item, auditedItemFields),
          })
        }
        return item
      }),
    deleteItem: capabilityProcedure('manage_inventory')
      .input(itemIdInputSchema)
      .mutation(async ({ ctx, input }) => {
        const item = await deleteItem(
          {
            items: itemRepository,
            stock: stockStore,
            recurring: recurringInvoices,
          },
          input.companyId,
          input.itemId,
        )
        await recordMasterEvent(audit, {
          companyId: item.companyId,
          actorUserId: ctx.userId,
          action: 'item.deleted',
          entityType: 'item',
          entityId: item.id,
          label: item.name,
        })
      }),
    bulkUpdateItems: capabilityProcedure('manage_inventory')
      .input(bulkUpdateInputSchema)
      .mutation(({ ctx, input }) =>
        postingTransaction(async (tx) => {
          const saved = await bulkUpdateItems(tx.items, input)
          for (const { before, after } of saved) {
            await recordMasterEvent(tx.audit, {
              companyId: after.companyId,
              actorUserId: ctx.userId,
              action: 'item.updated',
              entityType: 'item',
              entityId: after.id,
              label: after.name,
              changes: diffFields(before, after, bulkItemFields),
            })
          }
          return { updatedCount: saved.length }
        }),
      ),
    setItemsActive: capabilityProcedure('manage_inventory')
      .input(
        z.object({
          companyId: z.string().uuid(),
          itemIds: itemIdsSchema,
          isActive: z.boolean(),
        }),
      )
      .mutation(({ ctx, input }) =>
        postingTransaction(async (tx) => {
          const changed = await setItemsActive(tx.items, input)
          for (const item of changed) {
            await recordMasterEvent(tx.audit, {
              companyId: item.companyId,
              actorUserId: ctx.userId,
              action: input.isActive ? 'item.activated' : 'item.deactivated',
              entityType: 'item',
              entityId: item.id,
              label: item.name,
            })
          }
          return { changedCount: changed.length }
        }),
      ),
    bulkDeleteItems: capabilityProcedure('manage_inventory')
      .input(z.object({ companyId: z.string().uuid(), itemIds: itemIdsSchema }))
      .mutation(async ({ ctx, input }) => {
        const { deleted, kept } = await bulkDeleteItems(
          {
            items: itemRepository,
            stock: stockStore,
            recurring: recurringInvoices,
          },
          input.companyId,
          input.itemIds,
        )
        for (const item of deleted) {
          await recordMasterEvent(audit, {
            companyId: item.companyId,
            actorUserId: ctx.userId,
            action: 'item.deleted',
            entityType: 'item',
            entityId: item.id,
            label: item.name,
          })
        }
        return { deletedCount: deleted.length, kept }
      }),
    handsetGaps: capabilityProcedure('view')
      .input(itemIdInputSchema)
      .query(async ({ input }) => {
        const item = await itemRepository.findById(input.itemId)
        if (!item || item.companyId !== input.companyId) {
          throw new ItemNotFoundError(input.itemId)
        }
        return gapsFor(
          item,
          (await handsets?.units.listByCompanyId(input.companyId)) ?? [],
        )
      }),
    numberStock: capabilityProcedure('manage_inventory')
      .input(numberStockInputSchema)
      .mutation(async ({ ctx, input }) => {
        const item = await itemRepository.findById(input.itemId)
        if (!item || item.companyId !== input.companyId) {
          throw new ItemNotFoundError(input.itemId)
        }
        if (!item.tracksInventory) {
          throw new ImeiError(`${item.name} does not keep stock.`)
        }
        const tracked = { ...item, tracksImei: true }
        const updated = await postingTransaction(async (tx) => {
          const units = (await tx.units?.listByCompanyId(input.companyId)) ?? []
          await numberHandsets(
            tx.units,
            tracked,
            await gapsFor(item, units),
            input.godowns,
            item.tracksImei,
          )
          return tx.items.update(tracked)
        })
        await recordMasterEvent(audit, {
          companyId: item.companyId,
          actorUserId: ctx.userId,
          action: 'item.updated',
          entityType: 'item',
          entityId: item.id,
          label: item.name,
          changes: diffFields(item, updated, auditedItemFields),
        })
      }),
    correctHandset: capabilityProcedure('manage_inventory')
      .input(
        z.object({
          companyId: z.string().uuid(),
          unitId: z.string().uuid(),
          imei1: z.string(),
          imei2: z.string().optional(),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const { before, after } = await postingTransaction(async (tx) => {
          const corrected = await correctHandset(tx.units, input)
          const billId = corrected.before.purchaseBillId
          const bill = billId ? await tx.bills.findById(billId) : null
          const line = bill?.lines.find((entry) =>
            entry.imeis?.some(({ imei1 }) => imei1 === corrected.before.imei1),
          )
          if (bill && bill.companyId === input.companyId && line?.imeis) {
            await tx.bills.saveLineImeis?.(
              bill.id,
              line.id,
              line.imeis.map((entry) =>
                entry.imei1 === corrected.before.imei1
                  ? {
                      imei1: corrected.after.imei1,
                      imei2: corrected.after.imei2,
                    }
                  : entry,
              ),
            )
          }
          return corrected
        })
        const item = await itemRepository.findById(before.itemId)
        const numbers = (unit: ItemUnitRecord) =>
          [unit.imei1, unit.imei2].filter(Boolean).join(' / ')
        await recordMasterEvent(audit, {
          companyId: input.companyId,
          actorUserId: ctx.userId,
          action: 'item.updated',
          entityType: 'item',
          entityId: before.itemId,
          label: item?.name ?? '',
          changes: diffFields(
            { imei: numbers(before) },
            { imei: numbers(after) },
            ['imei'],
          ),
        })
      }),
    /** Stock of batch-kept items, batch by batch, soonest expiry first. */
    batches: capabilityProcedure('view')
      .input(z.object({ companyId: z.string().uuid() }))
      .query(async ({ input }) => {
        const tracked = (
          await itemRepository.listByCompanyId(input.companyId)
        ).filter((item) => item.tracksBatch)
        if (tracked.length === 0) return []
        const movements = await stockStore.listByItemIds(
          input.companyId,
          tracked.map((item) => item.id),
        )
        const names = new Map(tracked.map((item) => [item.id, item]))
        return batchBalances(movements)
          .filter((batch) => Number(batch.quantity) !== 0)
          .map((batch) => ({
            ...batch,
            itemName: names.get(batch.itemId)?.name ?? '',
            unit: names.get(batch.itemId)?.baseUnit ?? '',
          }))
          .sort((a, b) =>
            (a.expiryDate || '9999').localeCompare(b.expiryDate || '9999'),
          )
      }),
    listHandsets: capabilityProcedure('view')
      .input(listByCompanyInputSchema)
      .query(async ({ input }) => {
        return (await handsets?.units.listByCompanyId(input.companyId)) ?? []
      }),
    findHandset: capabilityProcedure('view')
      .input(z.object({ companyId: z.string().uuid(), imei: z.string() }))
      .query(async ({ input }) => {
        const found = await handsets?.units.findByImeis(input.companyId, [
          input.imei.trim(),
        ])
        const unit = found?.at(0)
        if (!unit) return null
        const [item, invoice, bill] = await Promise.all([
          itemRepository.findById(unit.itemId),
          unit.salesInvoiceId
            ? handsets?.invoices.findById(unit.salesInvoiceId)
            : null,
          unit.purchaseBillId
            ? handsets?.bills.findById(unit.purchaseBillId)
            : null,
        ])
        return {
          ...unit,
          itemName: item?.name ?? '',
          invoiceNumber: invoice?.invoiceNumber ?? '',
          invoiceDate: invoice?.invoiceDate ?? '',
          customerName: invoice?.partyNameSnapshot ?? '',
          billNumber: bill?.supplierBillNumber ?? '',
          billDate: bill?.billDate ?? '',
          supplierName: bill?.partyNameSnapshot ?? '',
        }
      }),
    assignBarcodes: capabilityProcedure('manage_inventory')
      .input(assignBarcodesInputSchema)
      .mutation(({ input }) => {
        return assignMissingBarcodes(itemRepository, input)
      }),
    recordStockMovement: capabilityProcedure('manage_inventory')
      .input(stockMovementInputSchema)
      .mutation(async ({ input }) => {
        const item = await itemRepository.findById(input.itemId)
        if (item?.tracksImei) {
          throw new ImeiError(
            `${item.name} is tracked by IMEI, so its stock changes only through bills.`,
          )
        }
        const [first] = await recordStockMovements(
          stockStore,
          stockStore,
          await splitAcrossBatches(stockStore, input.companyId, [input]),
        )
        return first
      }),
    listManufactures: capabilityProcedure('view')
      .input(listByCompanyInputSchema)
      .query(({ input }) =>
        listManufactures({ stock: stockStore }, input.companyId),
      ),
    manufacture: capabilityProcedure('manage_inventory')
      .input(manufactureInputSchema)
      .mutation(({ ctx, input }) =>
        postingTransaction(async (tx) => {
          const godowns = await godownRepository.listByCompanyId(
            input.companyId,
          )
          const entry = await postManufacture(
            {
              stock: tx.stock,
              items: tx.items,
              sequences: tx.sequences,
              financialYears: financialYearRepository,
              posting: tx.posting,
              ledgers: tx.ledgers ?? ledgerAccountRepository,
            },
            {
              ...input,
              godownName: (
                godowns.find((godown) => godown.isDefault) ?? godowns.at(0)
              )?.name,
            },
          )
          await recordMasterEvent(tx.audit, {
            companyId: input.companyId,
            actorUserId: ctx.userId,
            action: 'manufacture.posted',
            entityType: 'stock_journal',
            entityId: entry.documentNumber,
            label: entry.documentNumber,
          })
          return entry
        }),
      ),
    cancelManufacture: capabilityProcedure('manage_inventory')
      .input(
        listByCompanyInputSchema.extend({
          documentNumber: z.string().min(1).max(40),
        }),
      )
      .mutation(({ ctx, input }) =>
        postingTransaction(async (tx) => {
          const godowns = await godownRepository.listByCompanyId(
            input.companyId,
          )
          await cancelManufacture(
            {
              stock: tx.stock,
              items: tx.items,
              posting: tx.posting,
              ledgers: tx.ledgers ?? ledgerAccountRepository,
            },
            {
              ...input,
              defaultGodownName: (
                godowns.find((godown) => godown.isDefault) ?? godowns.at(0)
              )?.name,
            },
          )
          await recordMasterEvent(tx.audit, {
            companyId: input.companyId,
            actorUserId: ctx.userId,
            action: 'manufacture.cancelled',
            entityType: 'stock_journal',
            entityId: input.documentNumber,
            label: input.documentNumber,
          })
        }),
      ),
    postStockAdjustment: capabilityProcedure('manage_inventory')
      .input(stockAdjustmentInputSchema)
      .mutation(({ ctx, input }) => {
        return postingTransaction(async (tx) => {
          const result = await postStockAdjustment(
            {
              stock: tx.stock,
              posting: tx.posting,
              sequences: tx.sequences,
              items: tx.items,
              ledgers: ledgerAccountRepository,
              financialYears: financialYearRepository,
              godowns: godownRepository,
            },
            input,
          )
          await recordMasterEvent(tx.audit, {
            companyId: input.companyId,
            actorUserId: ctx.userId,
            action: 'stock_adjustment.posted',
            entityType: 'stock_journal',
            entityId: result.documentNumber,
            label: result.documentNumber,
          })
          return result
        })
      }),
    postGodownTransfer: capabilityProcedure('manage_inventory')
      .input(godownTransferInputSchema)
      .mutation(({ input }) => {
        return postingTransaction(({ stock, sequences, items }) =>
          postGodownTransfer(
            {
              stock,
              sequences,
              items,
              financialYears: financialYearRepository,
              godowns: godownRepository,
            },
            input,
          ),
        )
      }),
    godownStock: capabilityProcedure('view')
      .input(listByCompanyInputSchema)
      .query(async ({ input }) => {
        const [items, movements, godowns] = await Promise.all([
          listItemsByCompany(itemRepository, input.companyId),
          stockStore.listByCompanyId(input.companyId),
          listGodownsByCompany(godownRepository, input.companyId),
        ])
        const defaultGodownName =
          (godowns.find((godown) => godown.isDefault) ?? godowns.at(0))?.name ??
          DEFAULT_GODOWN_NAME
        const itemById = new Map(items.map((item) => [item.id, item]))

        return foldGodownStock(movements, defaultGodownName).map((row) => ({
          ...row,
          itemName: itemById.get(row.itemId)?.name ?? 'Unknown item',
          unit: itemById.get(row.itemId)?.baseUnit ?? '',
        }))
      }),
    itemStockHistory: capabilityProcedure('view')
      .input(stockBalanceInputSchema)
      .query(({ input }) => {
        return buildStockLedger(
          { movements: stockStore },
          input.companyId,
          input.itemId,
        )
      }),
    getCurrentStock: capabilityProcedure('view')
      .input(stockBalanceInputSchema)
      .query(({ input }) => {
        return getCurrentStock(stockStore, input.companyId, input.itemId)
      }),
    listStockBalances: capabilityProcedure('view')
      .input(listByCompanyInputSchema)
      .query(async ({ input }) => {
        const [items, balances] = await Promise.all([
          listItemsByCompany(itemRepository, input.companyId),
          stockStore.listBalancesByCompany(input.companyId),
        ])
        const itemById = new Map(items.map((item) => [item.id, item]))

        return balances.map((balance) => {
          const item = itemById.get(balance.itemId)
          const tracksInventory = item?.tracksInventory ?? true
          return {
            itemId: balance.itemId,
            itemName: item?.name ?? 'Unknown item',
            unit: item?.baseUnit ?? '',
            quantity: balance.quantity,
            value: balance.value,
            avgRate: averageRate(balance),
            tracksInventory,
            isLow: needsRestock({
              quantity: balance.quantity,
              reorderLevel: item?.reorderLevel,
              tracksInventory,
            }),
          }
        })
      }),
  } satisfies TRPCRouterRecord
}
