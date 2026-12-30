import {
  dryRunImportItems,
  dryRunImportOpeningBalances,
  dryRunImportOpeningStock,
  dryRunImportParties,
  importNameKey,
  isServiceRow,
} from '#/features/imports/import-dry-run-service.ts'
import { ImeiError } from '#/features/inventory/item-unit-service.ts'
import { createParty } from '#/features/parties/party-service.ts'
import { InvalidItemError, createItem } from '#/features/inventory/item-service.ts'
import {
  postOpeningStock,
  resolveOpeningStockAccounts,
} from '#/features/inventory/opening-stock-service.ts'
import { postLedgerEntry } from '#/features/accounting/posting-engine.ts'
import { listLedgerAccountsByCompany } from '#/features/accounting/chart-of-accounts.ts'

import type {
  ImportItemRow,
  ImportOpeningBalanceRow,
  ImportPartyRow,
  ImportStockRow,
} from '#/features/imports/import-dry-run-service.ts'
import type { PartyRepository } from '#/features/parties/party-service.ts'
import type { ItemRepository } from '#/features/inventory/item-service.ts'
import type {
  StockBalanceRepository,
  StockMovementRepository,
} from '#/features/inventory/stock-movement-service.ts'
import type { LedgerAccountRepository } from '#/features/accounting/chart-of-accounts.ts'
import type { LedgerPostingRepository } from '#/features/accounting/posting-engine.ts'

/** Placeholder the HSN summary also uses until the user sets the real code. */
const UNKNOWN_HSN = '0000'

function formatGstRate(rate: string | undefined): string {
  return Number(rate?.trim() || '0').toFixed(2)
}

/** Opening stock matches existing items by name, ignoring case and spacing. */
function itemNameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase()
}

export type CommitImportResult = {
  createdCount: number
  skippedCount: number
  errors: Array<{ rowNumber: number; messages: Array<string> }>
  wroteData: true
}

export async function commitImportParties(
  repository: PartyRepository,
  input: {
    companyId: string
    rows: Array<ImportPartyRow>
    receivableAccountId: string
    payableAccountId: string
  },
): Promise<CommitImportResult> {
  const dryRun = dryRunImportParties(input.rows)
  if (dryRun.errors.length > 0) {
    return {
      createdCount: 0,
      skippedCount: dryRun.errors.length,
      errors: dryRun.errors,
      wroteData: true,
    }
  }

  const existing = new Set(
    (await repository.listByCompanyId(input.companyId)).map((party) =>
      importNameKey(party.name),
    ),
  )
  let createdCount = 0
  let skippedCount = 0
  for (const row of input.rows) {
    if (existing.has(importNameKey(row.name))) {
      skippedCount += 1
      continue
    }
    const partyType = row.partyType as 'customer' | 'supplier' | 'both'
    await createParty(repository, {
      companyId: input.companyId,
      name: row.name,
      partyType,
      gstin: row.gstin,
      stateCode: row.stateCode,
      pan: row.pan,
      contactPhone: row.contactPhone,
      contactEmail: row.contactEmail,
      whatsappNumber: row.whatsappNumber,
      addressLine1: row.addressLine1,
      addressLine2: row.addressLine2,
      city: row.city,
      pincode: row.pincode,
      partyGroup: row.partyGroup,
      creditLimit: row.creditLimit?.trim() || null,
      paymentTermsDays: Number(row.paymentTermsDays?.trim() || 30),
      receivableAccountId:
        partyType === 'supplier' ? null : input.receivableAccountId,
      payableAccountId:
        partyType === 'customer' ? null : input.payableAccountId,
    })
    createdCount += 1
  }

  return {
    createdCount,
    skippedCount,
    errors: [],
    wroteData: true,
  }
}

export async function commitImportOpeningStock(
  deps: {
    items: ItemRepository
    stock: StockMovementRepository & StockBalanceRepository
    posting: LedgerPostingRepository
    ledgers: LedgerAccountRepository
  },
  input: {
    companyId: string
    rows: Array<ImportStockRow>
    occurredOn: string
  },
): Promise<CommitImportResult> {
  const dryRun = dryRunImportOpeningStock(input.rows)
  if (dryRun.errors.length > 0) {
    return {
      createdCount: 0,
      skippedCount: dryRun.errors.length,
      errors: dryRun.errors,
      wroteData: true,
    }
  }

  const accounts = await resolveOpeningStockAccounts(
    deps.ledgers,
    input.companyId,
  )
  const existingByName = new Map(
    (await deps.items.listByCompanyId(input.companyId)).map((item) => [
      itemNameKey(item.name),
      item,
    ]),
  )
  // An import carries no IMEI numbers. Checked before anything is written.
  for (const row of input.rows) {
    const existing = existingByName.get(itemNameKey(row.itemName))
    if (existing?.tracksImei) {
      throw new ImeiError(
        `${existing.name} is tracked by IMEI, so its stock cannot be imported.`,
      )
    }
  }
  let createdCount = 0
  for (const row of input.rows) {
    const item =
      existingByName.get(itemNameKey(row.itemName)) ??
      (await createItem(deps.items, {
        companyId: input.companyId,
        name: row.itemName,
        hsnCode: row.hsn?.trim() || UNKNOWN_HSN,
        gstRate: formatGstRate(row.gstRate),
        baseUnit: row.unit,
        purchaseRate: row.rate,
        saleRate: row.rate,
        tracksInventory: true,
      }))
    existingByName.set(itemNameKey(item.name), item)
    await postOpeningStock(deps, {
      ...accounts,
      companyId: input.companyId,
      itemId: item.id,
      itemName: item.name,
      unit: row.unit,
      quantity: row.quantity,
      rate: row.rate,
      occurredOn: input.occurredOn,
      referenceType: 'import_opening',
      referenceId: item.id,
    })
    createdCount += 1
  }

  return {
    createdCount,
    skippedCount: 0,
    errors: [],
    wroteData: true,
  }
}

export async function commitImportItems(
  items: ItemRepository,
  input: {
    companyId: string
    rows: Array<ImportItemRow>
  },
): Promise<CommitImportResult> {
  const dryRun = dryRunImportItems(input.rows)
  if (dryRun.errors.length > 0) {
    return {
      createdCount: 0,
      skippedCount: dryRun.errors.length,
      errors: dryRun.errors,
      wroteData: true,
    }
  }

  // One read for the whole file; createItem checks names against it.
  const known = await items.listByCompanyId(input.companyId)
  const existing = new Set(known.map((item) => importNameKey(item.name)))
  const listed = [...known]
  const repository: ItemRepository = {
    create: async (item) => {
      const created = await items.create(item)
      listed.push(created)
      return created
    },
    update: (item) => items.update(item),
    findById: (id) => items.findById(id),
    delete: (companyId, itemId) => items.delete(companyId, itemId),
    listByCompanyId: async () => listed,
  }

  let createdCount = 0
  let skippedCount = 0
  for (const [index, row] of input.rows.entries()) {
    if (existing.has(importNameKey(row.name))) {
      skippedCount += 1
      continue
    }
    try {
      await createItem(repository, {
        companyId: input.companyId,
        name: row.name,
        alias: row.alias,
        barcode: row.barcode,
        itemGroup: row.itemGroup,
        hsnCode: row.hsn.trim() || UNKNOWN_HSN,
        gstRate: formatGstRate(row.gstRate),
        baseUnit: row.unit,
        purchaseRate: row.purchaseRate?.trim() || row.rate,
        saleRate: row.rate,
        saleRateInclusive: /^(y|true|1)/i.test(
          row.saleRateInclusive?.trim() ?? '',
        ),
        mrp: row.mrp,
        wholesaleRate: row.wholesaleRate,
        wholesaleMinQuantity: row.wholesaleMinQuantity,
        saleDiscountPercent: row.saleDiscountPercent,
        reorderLevel: row.reorderLevel,
        location: row.location,
        description: row.description,
        tracksInventory: !isServiceRow(row),
      })
    } catch (error) {
      if (!(error instanceof InvalidItemError)) throw error
      throw new InvalidItemError(
        `Row ${index + 1} (${row.name.trim()}): ${error.message} Nothing was imported.`,
      )
    }
    createdCount += 1
  }

  return {
    createdCount,
    skippedCount,
    errors: [],
    wroteData: true,
  }
}

export async function commitImportOpeningBalances(
  ledgers: LedgerAccountRepository,
  posting: LedgerPostingRepository,
  input: {
    companyId: string
    entryDate: string
    rows: Array<ImportOpeningBalanceRow>
  },
): Promise<CommitImportResult> {
  const dryRun = dryRunImportOpeningBalances(input.rows)
  if (dryRun.errors.length > 0) {
    return {
      createdCount: 0,
      skippedCount: dryRun.errors.length,
      errors: dryRun.errors,
      wroteData: true,
    }
  }

  const accounts = await listLedgerAccountsByCompany(ledgers, input.companyId)
  const accountByCode = new Map(
    accounts.map((account) => [account.code, account]),
  )
  const lines: Array<{
    ledgerAccountId: string
    debit: string
    credit: string
  }> = []

  for (const [index, row] of input.rows.entries()) {
    const account = accountByCode.get(row.ledgerCode.trim())
    if (!account) {
      return {
        createdCount: 0,
        skippedCount: input.rows.length,
        errors: [
          {
            rowNumber: index + 1,
            messages: [`Ledger code not found: ${row.ledgerCode}`],
          },
        ],
        wroteData: true,
      }
    }

    const debit = row.openingDebit.trim() || '0.00'
    const credit = row.openingCredit.trim() || '0.00'
    if (Number(debit) > 0) {
      lines.push({
        ledgerAccountId: account.id,
        debit,
        credit: '0.00',
      })
    }
    if (Number(credit) > 0) {
      lines.push({
        ledgerAccountId: account.id,
        debit: '0.00',
        credit,
      })
    }
  }

  await postLedgerEntry(posting, {
    companyId: input.companyId,
    entryDate: input.entryDate,
    narration: 'Imported opening balances',
    voucherType: 'journal',
    lines,
  })

  return {
    createdCount: input.rows.length,
    skippedCount: 0,
    errors: [],
    wroteData: true,
  }
}
