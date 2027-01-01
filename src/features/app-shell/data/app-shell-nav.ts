import type { LucideIcon } from 'lucide-react'
import {
  BanknoteIcon,
  CalendarClockIcon,
  BookOpenIcon,
  BoxesIcon,
  BriefcaseBusinessIcon,
  Building2Icon,
  ClipboardListIcon,
  CoinsIcon,
  CreditCardIcon,
  FileBarChartIcon,
  FileSignatureIcon,
  FileTextIcon,
  HandCoinsIcon,
  LandmarkIcon,
  LayersIcon,
  LayoutDashboardIcon,
  ListChecksIcon,
  ListTreeIcon,
  PackageCheckIcon,
  PackageIcon,
  FactoryIcon,
  PiggyBankIcon,
  Repeat2Icon,
  ReceiptIcon,
  ReceiptIndianRupeeIcon,
  ScanBarcodeIcon,
  ScanTextIcon,
  Settings2Icon,
  ShoppingCartIcon,
  SparklesIcon,
  StoreIcon,
  TicketCheckIcon,
  TrendingUpIcon,
  Undo2Icon,
  UploadIcon,
  UsersIcon,
  WalletIcon,
  WarehouseIcon,
} from 'lucide-react'

import type { Capability } from '#/features/companies/membership-service.ts'

export type AppNavPath =
  | '/app/dashboard'
  | '/app/assistant'
  | '/app/masters/chart-of-accounts'
  | '/app/masters/companies'
  | '/app/masters/company-profile'
  | '/app/masters/parties'
  | '/app/masters/items'
  | '/app/masters/godowns'
  | '/app/accounting/journal'
  | '/app/sales'
  | '/app/sales/counter'
  | '/app/sales/documents'
  | '/app/sales/recurring'
  | '/app/purchases'
  | '/app/purchase-orders'
  | '/app/purchase-grns'
  | '/app/payments'
  | '/app/bank-accounts'
  | '/app/cash-in-hand'
  | '/app/cheques'
  | '/app/expiry'
  | '/app/loans'
  | '/app/bank-reconciliation'
  | '/app/expenses'
  | '/app/other-income'
  | '/app/manufacturing'
  | '/app/returns'
  | '/app/inventory'
  | '/app/imports'
  | '/app/ocr'
  | '/app/reports'
  | '/app/settings'

/** Opens a blank entry of the page it belongs to. */
export type NavCreateAction = {
  label: string
  to:
    | '/app/sales/new'
    | '/app/purchases/new'
    | '/app/payments'
    | '/app/expenses'
    | '/app/other-income'
    | '/app/bank-accounts'
    | '/app/loans'
    | '/app/masters/items'
    | '/app/masters/parties'
  search?: { new: true; mode?: 'receipts' }
  capability: Capability
}

export type AppNavItem = {
  label: string
  path: AppNavPath
  icon: LucideIcon
  requiredCapability?: Capability
  create?: NavCreateAction
}

export type AppNavSection =
  | ({ kind: 'link' } & AppNavItem)
  | {
      kind: 'group'
      label: string
      icon: LucideIcon
      items: [AppNavItem, ...Array<AppNavItem>]
    }

export const appNav: Array<AppNavSection> = [
  {
    kind: 'link',
    label: 'Ask AI',
    path: '/app/assistant',
    icon: SparklesIcon,
    requiredCapability: 'view_reports',
  },
  {
    kind: 'link',
    label: 'Dashboard',
    path: '/app/dashboard',
    icon: LayoutDashboardIcon,
  },
  {
    kind: 'group',
    label: 'Sales',
    icon: TrendingUpIcon,
    items: [
      {
        label: 'Sale invoices',
        path: '/app/sales',
        icon: FileTextIcon,
        create: {
          label: 'New sale',
          to: '/app/sales/new',
          capability: 'post_sales',
        },
      },
      {
        label: 'Counter billing',
        path: '/app/sales/counter',
        icon: ScanBarcodeIcon,
        requiredCapability: 'post_sales',
      },
      {
        label: 'Quotations & orders',
        path: '/app/sales/documents',
        icon: FileSignatureIcon,
      },
      { label: 'Returns', path: '/app/returns', icon: Undo2Icon },
      {
        label: 'Recurring sales',
        path: '/app/sales/recurring',
        icon: Repeat2Icon,
      },
    ],
  },
  {
    kind: 'group',
    label: 'Purchase',
    icon: ShoppingCartIcon,
    items: [
      {
        label: 'Purchase bills',
        path: '/app/purchases',
        icon: ReceiptIcon,
        create: {
          label: 'New purchase',
          to: '/app/purchases/new',
          capability: 'post_purchase',
        },
      },
      {
        label: 'Purchase orders',
        path: '/app/purchase-orders',
        icon: ClipboardListIcon,
      },
      {
        label: 'Goods received',
        path: '/app/purchase-grns',
        icon: PackageCheckIcon,
      },
      { label: 'Scanned bills', path: '/app/ocr', icon: ScanTextIcon },
    ],
  },
  {
    kind: 'group',
    label: 'Cash & bank',
    icon: WalletIcon,
    items: [
      {
        label: 'Receipts & payments',
        path: '/app/payments',
        icon: BanknoteIcon,
        create: {
          label: 'New receipt',
          to: '/app/payments',
          search: { mode: 'receipts', new: true },
          capability: 'post_payment',
        },
      },
      {
        label: 'Bank accounts',
        path: '/app/bank-accounts',
        icon: LandmarkIcon,
        create: {
          label: 'New bank account',
          to: '/app/bank-accounts',
          search: { new: true },
          capability: 'post_voucher',
        },
      },
      { label: 'Cash in hand', path: '/app/cash-in-hand', icon: CoinsIcon },
      { label: 'Cheques', path: '/app/cheques', icon: TicketCheckIcon },
      {
        label: 'Loan accounts',
        path: '/app/loans',
        icon: HandCoinsIcon,
        create: {
          label: 'New loan',
          to: '/app/loans',
          search: { new: true },
          capability: 'post_voucher',
        },
      },
      {
        label: 'Expenses',
        path: '/app/expenses',
        icon: CreditCardIcon,
        create: {
          label: 'New expense',
          to: '/app/expenses',
          search: { new: true },
          capability: 'post_voucher',
        },
      },
      {
        label: 'Other income',
        path: '/app/other-income',
        icon: PiggyBankIcon,
        create: {
          label: 'New income',
          to: '/app/other-income',
          search: { new: true },
          capability: 'post_voucher',
        },
      },
      {
        label: 'Bank reconciliation',
        path: '/app/bank-reconciliation',
        icon: ListChecksIcon,
        requiredCapability: 'reconcile_bank',
      },
    ],
  },
  {
    kind: 'group',
    label: 'Items & stock',
    icon: BoxesIcon,
    items: [
      {
        label: 'Items',
        path: '/app/masters/items',
        icon: PackageIcon,
        create: {
          label: 'New item',
          to: '/app/masters/items',
          search: { new: true },
          capability: 'manage_inventory',
        },
      },
      { label: 'Stock', path: '/app/inventory', icon: LayersIcon },
      { label: 'Manufacturing', path: '/app/manufacturing', icon: FactoryIcon },
      { label: 'Batch expiry', path: '/app/expiry', icon: CalendarClockIcon },
      { label: 'Godowns', path: '/app/masters/godowns', icon: WarehouseIcon },
    ],
  },
  {
    kind: 'link',
    label: 'Customers & suppliers',
    path: '/app/masters/parties',
    icon: UsersIcon,
    create: {
      label: 'New party',
      to: '/app/masters/parties',
      search: { new: true },
      capability: 'manage_masters',
    },
  },
  {
    kind: 'group',
    label: 'GST & reports',
    icon: ReceiptIndianRupeeIcon,
    items: [
      { label: 'Reports', path: '/app/reports', icon: FileBarChartIcon },
      { label: 'Journal', path: '/app/accounting/journal', icon: BookOpenIcon },
    ],
  },
  {
    kind: 'group',
    label: 'My business',
    icon: BriefcaseBusinessIcon,
    items: [
      {
        label: 'Business profile',
        path: '/app/masters/company-profile',
        icon: Building2Icon,
      },
      {
        label: 'All businesses',
        path: '/app/masters/companies',
        icon: StoreIcon,
      },
      {
        label: 'Chart of accounts',
        path: '/app/masters/chart-of-accounts',
        icon: ListTreeIcon,
      },
      { label: 'Import data', path: '/app/imports', icon: UploadIcon },
    ],
  },
  {
    kind: 'link',
    label: 'Settings',
    path: '/app/settings',
    icon: Settings2Icon,
  },
]

export const appNavItems: Array<AppNavItem> = appNav.flatMap((section) =>
  section.kind === 'link'
    ? [{ label: section.label, path: section.path, icon: section.icon }]
    : section.items,
)

/** The entries these capabilities may save, in menu order. */
export function navCreateActions(
  capabilities: Array<Capability>,
): Array<NavCreateAction> {
  return filterAppNav(appNav, capabilities)
    .flatMap((section) => (section.kind === 'link' ? [section] : section.items))
    .flatMap((item) =>
      item.create && capabilities.includes(item.create.capability)
        ? [item.create]
        : [],
    )
}

export function filterAppNav(
  sections: Array<AppNavSection>,
  capabilities: Array<Capability>,
): Array<AppNavSection> {
  const capabilitySet = new Set(capabilities)

  return sections
    .map((section) => {
      if (section.kind === 'link') {
        if (
          section.requiredCapability &&
          !capabilitySet.has(section.requiredCapability)
        ) {
          return null
        }
        return section
      }

      const items = section.items.filter(
        (item) =>
          !item.requiredCapability ||
          capabilitySet.has(item.requiredCapability),
      )
      if (items.length === 0) return null

      return {
        ...section,
        items: items as [AppNavItem, ...Array<AppNavItem>],
      }
    })
    .filter((section): section is AppNavSection => section !== null)
}

export function isAppNavPathActive(pathname: string, path: AppNavPath) {
  const normalizedPathname = pathname.replace(/\/$/, '') || '/'

  if (path === '/app/sales') {
    return (
      normalizedPathname === path ||
      (normalizedPathname.startsWith('/app/sales/') &&
        !normalizedPathname.startsWith('/app/sales/counter') &&
        !normalizedPathname.startsWith('/app/sales/documents') &&
        !normalizedPathname.startsWith('/app/sales/recurring'))
    )
  }

  if (path === '/app/sales/documents' || path === '/app/sales/recurring') {
    return (
      normalizedPathname === path || normalizedPathname.startsWith(`${path}/`)
    )
  }

  if (path === '/app/purchases') {
    return (
      normalizedPathname === path || normalizedPathname.startsWith(`${path}/`)
    )
  }

  // Sibling routes under /app/masters/ must not prefix-match each other.
  if (path.startsWith('/app/masters/')) {
    return normalizedPathname === path
  }

  return (
    normalizedPathname === path || normalizedPathname.startsWith(`${path}/`)
  )
}

export function navLinkActiveOptions(path: AppNavPath) {
  if (
    path === '/app/sales' ||
    path === '/app/sales/documents' ||
    path === '/app/purchases'
  ) {
    return undefined
  }

  return { exact: true } as const
}
