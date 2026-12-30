import { describe, expect, test } from 'vitest'

import { setupDefaultChartOfAccounts } from '#/features/accounting/chart-of-accounts.ts'
import { InMemoryLedgerAccountRepository } from '#/features/accounting/ledger-account-store.ts'
import { InMemoryLedgerPostingRepository } from '#/features/accounting/ledger-posting-store.ts'
import { createItem } from '#/features/inventory/item-service.ts'
import { getCurrentStock } from '#/features/inventory/stock-movement-service.ts'
import {
  InMemoryItemRepository,
  InMemoryStockStore,
} from '#/features/inventory/inventory-store.ts'
import { createParty } from '#/features/parties/party-service.ts'
import { InMemoryPartyRepository } from '#/features/parties/party-store.ts'
import {
  DuplicateSupplierBillError,
  postPurchaseBill,
} from '#/features/purchases/purchase-bill-service.ts'
import type {
  PurchaseBillRepository,
  PurchaseBillRecord,
} from '#/features/purchases/purchase-bill-service.ts'

class InMemoryPurchaseBillRepository implements PurchaseBillRepository {
  private bills: Array<PurchaseBillRecord> = []

  async findBySupplierBillNumber(input: {
    companyId: string
    supplierId: string
    supplierBillNumber: string
    financialYearStart: string
  }) {
    return (
      this.bills.find(
        (bill) =>
          bill.companyId === input.companyId &&
          bill.supplierId === input.supplierId &&
          bill.supplierBillNumber === input.supplierBillNumber &&
          bill.financialYearStart === input.financialYearStart,
      ) ?? null
    )
  }

  async create(bill: PurchaseBillRecord) {
    this.bills.push(bill)
    return bill
  }

  async findById(id: string) {
    return this.bills.find((bill) => bill.id === id) ?? null
  }

  async save(bill: PurchaseBillRecord) {
    const index = this.bills.findIndex((item) => item.id === bill.id)
    if (index >= 0) {
      this.bills[index] = bill
    }
    return bill
  }

  async listByCompanyId(companyId: string) {
    return this.bills.filter((bill) => bill.companyId === companyId)
  }

  list() {
    return this.bills
  }
}

async function seedPurchaseContext() {
  const ledgerAccounts = new InMemoryLedgerAccountRepository()
  const ledgerPosting = new InMemoryLedgerPostingRepository()
  const parties = new InMemoryPartyRepository()
  const items = new InMemoryItemRepository()
  const stock = new InMemoryStockStore()
  const bills = new InMemoryPurchaseBillRepository()

  const companyId = 'company-1'
  const accounts = await setupDefaultChartOfAccounts(ledgerAccounts, {
    companyId,
    businessType: 'wholesale',
  })

  const purchaseAccountId = accounts.find(
    (account) => account.systemKey === 'purchase',
  )!.id
  const inputGstAccountId = accounts.find(
    (account) => account.systemKey === 'input_gst',
  )!.id
  const payableAccountId = accounts.find(
    (account) => account.systemKey === 'supplier_payable',
  )!.id
  const stockAccountId = accounts.find(
    (account) => account.systemKey === 'stock_in_hand',
  )!.id

  const supplier = await createParty(parties, {
    companyId,
    name: 'Textile Mills Ltd',
    partyType: 'supplier',
    gstin: '24AABCU9603R1ZM',
    billingAddress: '12 Market Road, Surat',
    stateCode: '24',
    creditLimit: null,
    paymentTermsDays: 15,
    receivableAccountId: null,
    payableAccountId,
  })

  const item = await createItem(items, {
    companyId,
    name: 'Cotton Fabric',
    hsnCode: '5208',
    gstRate: '5.00',
    baseUnit: 'meter',
    purchaseRate: '80.00',
    saleRate: '120.00',
    tracksInventory: true,
  })

  return {
    companyId,
    accounts,
    purchaseAccountId,
    inputGstAccountId,
    payableAccountId,
    stockAccountId,
    supplier,
    item,
    ledgerPosting,
    stock,
    bills,
    items,
    parties,
  }
}

describe('postPurchaseBill', () => {
  test('posts purchase bill for 100 meters at Rs. 80 with 5% GST', async () => {
    const context = await seedPurchaseContext()

    const bill = await postPurchaseBill(
      {
        bills: context.bills,
        posting: context.ledgerPosting,
        stock: context.stock,
        items: context.items,
        parties: context.parties,
      },
      {
        companyId: context.companyId,
        companyStateCode: '27',
        financialYearStart: '2026-04-01',
        supplierId: context.supplier.id,
        supplierBillNumber: 'SUP-1001',
        billDate: '2026-07-11',
        dueDate: '2026-07-26',
        purchaseAccountId: context.purchaseAccountId,
        inputGstAccountId: context.inputGstAccountId,
        payableAccountId: context.payableAccountId,
        stockAccountId: context.stockAccountId,
        lines: [
          {
            itemId: context.item.id,
            description: 'Cotton Fabric',
            quantity: '100',
            unit: 'meter',
            rate: '80.00',
            gstRate: '5.00',
          },
        ],
      },
    )

    expect(
      await getCurrentStock(context.stock, context.companyId, context.item.id),
    ).toBe('100')
    expect(bill.taxableAmount).toBe('8000.00')
    expect(bill.totalGstAmount).toBe('400.00')
    expect(bill.totalAmount).toBe('8400.00')
    expect(context.ledgerPosting.list()).toHaveLength(1)

    const entry = context.ledgerPosting.list()[0]
    const stockLine = entry.lines.find(
      (line) => line.ledgerAccountId === context.stockAccountId,
    )
    const gstLine = entry.lines.find(
      (line) => line.ledgerAccountId === context.inputGstAccountId,
    )
    const payableLine = entry.lines.find(
      (line) => line.ledgerAccountId === context.payableAccountId,
    )

    expect(stockLine?.debit).toBe('8000.00')
    expect(gstLine?.debit).toBe('400.00')
    expect(payableLine?.credit).toBe('8400.00')
  })

  test.each([undefined, '', '  '])(
    'a bill without a due date (%j) is due on the bill date',
    async (dueDate) => {
      const context = await seedPurchaseContext()

      const bill = await postPurchaseBill(
        {
          bills: context.bills,
          posting: context.ledgerPosting,
          stock: context.stock,
          items: context.items,
          parties: context.parties,
        },
        {
          companyId: context.companyId,
          companyStateCode: '27',
          financialYearStart: '2026-04-01',
          supplierId: context.supplier.id,
          supplierBillNumber: 'SUP-1003',
          billDate: '2026-07-11',
          dueDate,
          purchaseAccountId: context.purchaseAccountId,
          inputGstAccountId: context.inputGstAccountId,
          payableAccountId: context.payableAccountId,
          stockAccountId: context.stockAccountId,
          lines: [
            {
              itemId: context.item.id,
              description: 'Cotton Fabric',
              quantity: '1',
              unit: 'meter',
              rate: '80.00',
              gstRate: '5.00',
            },
          ],
        },
      )

      expect(bill.dueDate).toBe('2026-07-11')
    },
  )

  test('a GST-inclusive price posts exactly the price entered', async () => {
    const context = await seedPurchaseContext()

    const bill = await postPurchaseBill(
      {
        bills: context.bills,
        posting: context.ledgerPosting,
        stock: context.stock,
        items: context.items,
        parties: context.parties,
      },
      {
        companyId: context.companyId,
        companyStateCode: '27',
        supplierStateCode: '27',
        financialYearStart: '2026-04-01',
        supplierId: context.supplier.id,
        supplierBillNumber: 'SUP-1002',
        billDate: '2026-07-11',
        dueDate: '2026-07-26',
        taxMode: 'inclusive',
        purchaseAccountId: context.purchaseAccountId,
        inputGstAccountId: context.inputGstAccountId,
        payableAccountId: context.payableAccountId,
        stockAccountId: context.stockAccountId,
        lines: [
          {
            itemId: context.item.id,
            description: 'Cut diamond',
            quantity: '1',
            unit: 'meter',
            rate: '100.00',
            gstRate: '0.25',
          },
        ],
      },
    )

    // Before: taxable 99.75 + GST 0.24 posted 99.99 against a price of 100.
    expect(bill.lines[0].taxableAmount).toBe('99.76')
    expect(bill.lines[0].gstAmount).toBe('0.24')
    expect(bill.totalAmount).toBe('100.00')
    const payable = context.ledgerPosting
      .list()[0]
      .lines.find((line) => line.ledgerAccountId === context.payableAccountId)
    expect(payable?.credit).toBe('100.00')
  })

  test('blocks duplicate supplier bill number for same supplier/company/financial year', async () => {
    const context = await seedPurchaseContext()

    const input = {
      companyId: context.companyId,
      companyStateCode: '27',
      financialYearStart: '2026-04-01',
      supplierId: context.supplier.id,
      supplierBillNumber: 'SUP-1001',
      billDate: '2026-07-11',
      dueDate: '2026-07-26',
      purchaseAccountId: context.purchaseAccountId,
      inputGstAccountId: context.inputGstAccountId,
      payableAccountId: context.payableAccountId,
      stockAccountId: context.stockAccountId,
      lines: [
        {
          itemId: context.item.id,
          description: 'Cotton Fabric',
          quantity: '100',
          unit: 'meter',
          rate: '80.00',
          gstRate: '5.00',
        },
      ],
    }

    await postPurchaseBill(
      {
        bills: context.bills,
        posting: context.ledgerPosting,
        stock: context.stock,
        items: context.items,
        parties: context.parties,
      },
      input,
    )

    await expect(
      postPurchaseBill(
        {
          bills: context.bills,
          posting: context.ledgerPosting,
          stock: context.stock,
          items: context.items,
          parties: context.parties,
        },
        input,
      ),
    ).rejects.toBeInstanceOf(DuplicateSupplierBillError)
  })
})

describe('purchase bill stock value', () => {
  test('values received stock at its share of taxable value plus charges', async () => {
    const context = await seedPurchaseContext()
    const service = await createItem(context.items, {
      companyId: context.companyId,
      name: 'Loading charges',
      hsnCode: '9967',
      gstRate: '18.00',
      baseUnit: 'job',
      purchaseRate: '0.00',
      saleRate: '0.00',
      tracksInventory: false,
    })

    await postPurchaseBill(
      {
        bills: context.bills,
        posting: context.ledgerPosting,
        stock: context.stock,
        items: context.items,
        parties: context.parties,
      },
      {
        companyId: context.companyId,
        companyStateCode: '27',
        financialYearStart: '2026-04-01',
        supplierId: context.supplier.id,
        supplierBillNumber: 'SUP-2001',
        billDate: '2026-07-11',
        dueDate: '2026-07-26',
        purchaseAccountId: context.purchaseAccountId,
        inputGstAccountId: context.inputGstAccountId,
        payableAccountId: context.payableAccountId,
        stockAccountId: context.stockAccountId,
        freight: '100.00',
        lines: [
          {
            itemId: context.item.id,
            description: 'Cotton Fabric',
            quantity: '10',
            unit: 'meter',
            rate: '75.00',
            gstRate: '5.00',
          },
          {
            itemId: service.id,
            description: 'Loading charges',
            quantity: '1',
            unit: 'job',
            rate: '250.00',
            gstRate: '18.00',
          },
        ],
      },
    )

    // Freight 100 split 750 : 250 → 75 to the fabric, 25 to the service.
    expect(
      await context.stock.getValue(context.companyId, context.item.id),
    ).toBe('825.00')
    const entry = context.ledgerPosting.list()[0]
    const debitOf = (accountId: string) =>
      entry.lines.find((line) => line.ledgerAccountId === accountId)?.debit
    expect(debitOf(context.stockAccountId)).toBe('825.00')
    expect(debitOf(context.purchaseAccountId)).toBe('275.00')
  })
})

describe('postPurchaseBill under reverse charge', () => {
  async function postRcmBill(
    overrides: Partial<Parameters<typeof postPurchaseBill>[1]> = {},
  ) {
    const context = await seedPurchaseContext()
    const rcmAccountId = 'rcm-gst-payable'
    const bill = await postPurchaseBill(
      {
        bills: context.bills,
        posting: context.ledgerPosting,
        stock: context.stock,
        items: context.items,
        parties: context.parties,
      },
      {
        companyId: context.companyId,
        companyStateCode: '27',
        financialYearStart: '2026-04-01',
        supplierId: context.supplier.id,
        supplierBillNumber: 'GTA-77',
        billDate: '2026-07-11',
        dueDate: '2026-07-26',
        reverseCharge: true,
        reverseChargeAccountId: rcmAccountId,
        freight: '100.00',
        purchaseAccountId: context.purchaseAccountId,
        inputGstAccountId: context.inputGstAccountId,
        payableAccountId: context.payableAccountId,
        stockAccountId: context.stockAccountId,
        lines: [
          {
            itemId: context.item.id,
            description: 'Cotton Fabric',
            quantity: '100',
            unit: 'meter',
            rate: '80.00',
            gstRate: '5.00',
          },
        ],
        ...overrides,
      },
    )
    return { context, bill, rcmAccountId }
  }

  test('owes the supplier only the value; the GST is our own liability with matching ITC', async () => {
    const { context, bill, rcmAccountId } = await postRcmBill()

    expect(bill.reverseCharge).toBe(true)
    expect(bill.taxableAmount).toBe('8000.00')
    expect(bill.totalGstAmount).toBe('400.00')
    expect(bill.totalAmount).toBe('8100.00')
    expect(bill.outstandingAmount).toBe('8100.00')
    expect(bill.lines[0].lineTotal).toBe('8000.00')

    const entry = context.ledgerPosting.list()[0]
    const amount = (accountId: string, side: 'debit' | 'credit') =>
      entry.lines.find((line) => line.ledgerAccountId === accountId)?.[side]
    expect(amount(context.stockAccountId, 'debit')).toBe('8100.00')
    expect(amount(context.inputGstAccountId, 'debit')).toBe('400.00')
    expect(amount(context.payableAccountId, 'credit')).toBe('8100.00')
    expect(amount(rcmAccountId, 'credit')).toBe('400.00')
  })

  test('needs prices without GST and a reverse charge ledger', async () => {
    await expect(postRcmBill({ taxMode: 'inclusive' })).rejects.toThrow(
      /reverse charge/i,
    )
    await expect(
      postRcmBill({ reverseChargeAccountId: undefined }),
    ).rejects.toThrow(/reverse charge/i)
  })
})

describe('bill discount before or after GST', () => {
  async function post(
    extra: {
      billDiscount: string
      billDiscountBeforeGst?: boolean
      taxMode?: 'inclusive'
    },
    rates = ['80.00', '20.00', '0.01'],
  ) {
    const context = await seedPurchaseContext()
    const bill = await postPurchaseBill(
      {
        bills: context.bills,
        posting: context.ledgerPosting,
        stock: context.stock,
        items: context.items,
        parties: context.parties,
      },
      {
        companyId: context.companyId,
        companyStateCode: '27',
        financialYearStart: '2026-04-01',
        supplierId: context.supplier.id,
        supplierBillNumber: 'SUP-2001',
        billDate: '2026-07-11',
        dueDate: '2026-07-26',
        purchaseAccountId: context.purchaseAccountId,
        inputGstAccountId: context.inputGstAccountId,
        payableAccountId: context.payableAccountId,
        stockAccountId: context.stockAccountId,
        ...extra,
        lines: rates.map((rate, index) => ({
          itemId: context.item.id,
          description: `Line ${index}`,
          quantity: '100',
          unit: 'meter',
          rate,
          gstRate: index === 1 ? '18.00' : '5.00',
        })),
      },
    )
    const [entry] = context.ledgerPosting.list()
    const total = (side: 'debit' | 'credit') =>
      entry.lines.reduce(
        (sum, line) => sum + Math.round(Number(line[side]) * 100),
        0,
      )
    return { bill, balanced: total('debit') === total('credit') }
  }

  test('after GST leaves the tax alone', async () => {
    const { bill, balanced } = await post({ billDiscount: '1000' }, [
      '80.00',
      '20.00',
    ])
    expect(bill.taxableAmount).toBe('10000.00')
    expect(bill.totalGstAmount).toBe('760.00')
    expect(bill.totalAmount).toBe('9760.00')
    expect(bill.billDiscount).toBe('1000.00')
    expect(balanced).toBe(true)
  })

  test('before GST lowers the value each line is taxed on', async () => {
    const { bill, balanced } = await post(
      { billDiscount: '1000', billDiscountBeforeGst: true },
      ['80.00', '20.00'],
    )
    expect(bill.lines.map((line) => line.taxableAmount)).toEqual([
      '7200.00',
      '1800.00',
    ])
    expect(bill.lines.map((line) => line.discountAmount)).toEqual([
      '800.00',
      '200.00',
    ])
    expect(bill.lines[0].discountPercent).toBe('10.00')
    expect(bill.taxableAmount).toBe('9000.00')
    expect(bill.totalGstAmount).toBe('684.00')
    expect(bill.totalAmount).toBe('9684.00')
    // It is in the lines now, so it must not come off the total again.
    expect(bill.billDiscount).toBe('0.00')
    expect(balanced).toBe(true)
  })

  test('uneven shares still take off exactly the discount', async () => {
    const { bill, balanced } = await post(
      { billDiscount: '333.33', billDiscountBeforeGst: true },
      ['33.33', '33.33', '33.33'],
    )
    expect(bill.taxableAmount).toBe('9665.67')
    expect(balanced).toBe(true)
  })

  test('comes off the value before GST when prices include GST', async () => {
    const { bill, balanced } = await post(
      {
        billDiscount: '1000',
        billDiscountBeforeGst: true,
        taxMode: 'inclusive',
      },
      ['105.00'],
    )
    expect(bill.taxableAmount).toBe('9000.00')
    expect(bill.totalGstAmount).toBe('450.00')
    expect(bill.lines[0].lineTotal).toBe('9450.00')
    expect(bill.lines[0].discountAmount).toBe('1050.00')
    expect(balanced).toBe(true)
  })

  test('cannot be more than the bill is worth', async () => {
    await expect(
      post({ billDiscount: '10000.01', billDiscountBeforeGst: true }, [
        '80.00',
        '20.00',
      ]),
    ).rejects.toThrow('Bill discount is more than the value of the bill')
  })
})

test('free goods on a purchase add stock but not cost', async () => {
  const context = await seedPurchaseContext()
  const bill = await postPurchaseBill(
    {
      bills: context.bills,
      posting: context.ledgerPosting,
      stock: context.stock,
      items: context.items,
      parties: context.parties,
    },
    {
      companyId: context.companyId,
      companyStateCode: '27',
      financialYearStart: '2026-04-01',
      supplierId: context.supplier.id,
      supplierBillNumber: 'SUP-FREE',
      billDate: '2026-07-11',
      purchaseAccountId: context.purchaseAccountId,
      inputGstAccountId: context.inputGstAccountId,
      payableAccountId: context.payableAccountId,
      stockAccountId: context.stockAccountId,
      lines: [
        {
          itemId: context.item.id,
          description: 'Cotton Fabric',
          freeQuantity: '10',
          quantity: '100',
          unit: 'meter',
          rate: '80.00',
          gstRate: '5.00',
        },
      ],
    },
  )

  expect(bill.totalAmount).toBe('8400.00')
  expect(
    await getCurrentStock(context.stock, context.companyId, context.item.id),
  ).toBe('110')
  const [movement] = await context.stock.listByReference(
    context.companyId,
    'purchase_bill',
    bill.id,
  )
  expect(movement.value).toBe('8000.00')
})
