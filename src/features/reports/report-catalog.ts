import type { ReportId } from '#/features/reports/report-specs.ts'

export const REPORT_CATEGORIES = [
  { id: 'sales', label: 'Sales' },
  { id: 'purchase', label: 'Purchase' },
  { id: 'parties', label: 'Parties' },
  { id: 'stock', label: 'Items and stock' },
  { id: 'gst', label: 'GST' },
  { id: 'accounts', label: 'Accounts' },
  { id: 'expenses', label: 'Expenses' },
  { id: 'money', label: 'Cash and bank' },
] as const

export type ReportCategory = (typeof REPORT_CATEGORIES)[number]['id']

/** Reports with their own layout, which the table engine does not run. */
export type AccountsReportId =
  | 'profit-loss'
  | 'balance-sheet'
  | 'trial-balance'
  | 'ledger-entries'
  | 'late-payments'
export type FilingReportId =
  'gstr-1' | 'gstr-3b' | 'gstr-2b' | 'accountant-files'

export type CatalogReportId = ReportId | AccountsReportId | FilingReportId

export type CatalogReport = {
  id: CatalogReportId
  title: string
  /** The name accountants look for, where it differs from the plain title. */
  accountingName?: string
  category: ReportCategory
  /** Other words people search with. */
  keywords?: string
}

/** In the order a shop owner is most likely to want them. */
export const REPORT_CATALOG: ReadonlyArray<CatalogReport> = [
  {
    id: 'sale-register',
    title: 'Sales',
    accountingName: 'Sale register',
    category: 'sales',
    keywords: 'sale report invoices bills list',
  },
  {
    id: 'bill-profit',
    title: 'Profit by bill',
    category: 'sales',
    keywords: 'bill wise invoice margin loss',
  },
  {
    id: 'item-profit',
    title: 'Profit by item',
    category: 'sales',
    keywords: 'item wise product margin best selling loss',
  },
  {
    id: 'party-profit',
    title: 'Profit by party',
    category: 'sales',
    keywords: 'party wise customer margin loss',
  },
  {
    id: 'category-profit',
    title: 'Profit by item category',
    category: 'sales',
    keywords: 'category wise group margin loss',
  },
  {
    id: 'sales-by-salesperson',
    title: 'Sales by salesperson',
    category: 'sales',
    keywords: 'salesman staff wise sales',
  },
  {
    id: 'discount-report',
    title: 'Discounts',
    category: 'sales',
    keywords: 'discount given received party',
  },
  {
    id: 'orders-pending',
    title: 'Pending orders',
    category: 'sales',
    keywords: 'sale order purchase order open',
  },
  {
    id: 'purchase-register',
    title: 'Purchases',
    accountingName: 'Purchase register',
    category: 'purchase',
    keywords: 'purchase report supplier bills list',
  },
  {
    id: 'party-balances',
    title: 'Party balances',
    accountingName: 'Receivables and payables',
    category: 'parties',
    keywords: 'all parties you will get give outstanding due udhaar khata',
  },
  {
    id: 'late-payments',
    title: 'Late payments',
    accountingName: 'Ageing',
    category: 'parties',
    keywords: 'overdue receivables payables aging days outstanding',
  },
  {
    id: 'party-sale-purchase',
    title: 'Sales and purchases by party',
    category: 'parties',
    keywords: 'customer supplier total business',
  },
  {
    id: 'party-by-item',
    title: 'Who buys an item',
    accountingName: 'Party report by item',
    category: 'parties',
    keywords: 'party item customer supplier',
  },
  {
    id: 'stock-summary',
    title: 'Stock in hand',
    accountingName: 'Stock summary and valuation',
    category: 'stock',
    keywords: 'inventory quantity value cost',
  },
  {
    id: 'low-stock',
    title: 'Low stock',
    category: 'stock',
    keywords: 'reorder minimum out of stock',
  },
  {
    id: 'item-detail',
    title: 'Item history',
    accountingName: 'Stock ledger',
    category: 'stock',
    keywords: 'item detail movement in out',
  },
  {
    id: 'stock-by-category',
    title: 'Stock by item category',
    category: 'stock',
    keywords: 'group value inventory',
  },
  {
    id: 'item-by-party',
    title: 'What a party buys',
    accountingName: 'Item report by party',
    category: 'stock',
    keywords: 'item party customer supplier',
  },
  {
    id: 'category-sale-purchase',
    title: 'Sales and purchases by item category',
    category: 'stock',
    keywords: 'group total',
  },
  {
    id: 'gstr-1',
    title: 'GSTR-1',
    category: 'gst',
    keywords: 'return outward sales b2b b2c json',
  },
  {
    id: 'gstr-3b',
    title: 'GSTR-3B',
    category: 'gst',
    keywords: 'return payable tax input credit',
  },
  {
    id: 'gstr-2b',
    title: 'GSTR-2B matching',
    category: 'gst',
    keywords: 'itc input credit reconciliation purchase portal',
  },
  {
    id: 'gst-rate',
    title: 'GST by tax rate',
    category: 'gst',
    keywords: 'slab 5 12 18 28 40 taxable',
  },
  {
    id: 'hsn-summary',
    title: 'Sales by HSN code',
    accountingName: 'HSN summary',
    category: 'gst',
    keywords: 'sac code',
  },
  {
    id: 'profit-loss',
    title: 'Profit and loss',
    category: 'accounts',
    keywords: 'p&l net profit income expense',
  },
  {
    id: 'balance-sheet',
    title: 'Balance sheet',
    category: 'accounts',
    keywords: 'assets liabilities equity capital',
  },
  {
    id: 'trial-balance',
    title: 'Trial balance',
    category: 'accounts',
    keywords: 'debit credit ledger accounts',
  },
  {
    id: 'ledger-entries',
    title: 'Ledger entries',
    accountingName: 'Journal',
    category: 'accounts',
    keywords: 'debit credit voucher narration day book',
  },
  {
    id: 'accountant-files',
    title: 'Files for your accountant',
    accountingName: 'Tally and JSON export',
    category: 'accounts',
    keywords: 'ca download xml export',
  },
  {
    id: 'expense-by-category',
    title: 'Expenses by category',
    category: 'expenses',
    keywords: 'spending rent salary total',
  },
  {
    id: 'expense-register',
    title: 'All expenses',
    accountingName: 'Expense register',
    category: 'expenses',
    keywords: 'expense list transactions',
  },
  {
    id: 'day-book',
    title: 'Day book',
    category: 'money',
    keywords: 'today daily summary closing',
  },
  {
    id: 'cash-flow',
    title: 'Money in and out',
    accountingName: 'Cash flow and cash book',
    category: 'money',
    keywords: 'cash bank opening closing balance',
  },
  {
    id: 'payment-modes',
    title: 'Payments by mode',
    category: 'money',
    keywords: 'cash upi card bank cheque collection',
  },
  {
    id: 'all-transactions',
    title: 'All transactions',
    category: 'money',
    keywords: 'every entry list',
  },
]

export function catalogReport(id: string) {
  return REPORT_CATALOG.find((report) => report.id === id)
}

export function searchReports(
  reports: ReadonlyArray<CatalogReport>,
  text: string,
) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean)
  return reports.filter((report) => {
    const category = REPORT_CATEGORIES.find((row) => row.id === report.category)
    const haystack = [
      report.title,
      report.accountingName,
      report.keywords,
      category?.label,
    ]
      .join(' ')
      .toLowerCase()
    return words.every((word) => haystack.includes(word))
  })
}

/** Where the tabs of the old single reports page went. */
export const OLD_REPORT_TABS = {
  gstr1: 'gstr-1',
  gstr3b: 'gstr-3b',
  gstr2b: 'gstr-2b',
  trial: 'trial-balance',
  pl: 'profit-loss',
  bs: 'balance-sheet',
  sales: 'bill-profit',
  ageing: 'late-payments',
  stock: 'stock-summary',
  valuation: 'stock-summary',
  daybook: 'ledger-entries',
  cashbook: 'cash-flow',
  hsn: 'hsn-summary',
  export: 'accountant-files',
} as const satisfies Record<string, CatalogReportId>
