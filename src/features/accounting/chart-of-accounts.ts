import { DomainError } from '#/lib/domain-error.ts'
import type { BusinessType } from '#/features/companies/company-service.ts'

export type LedgerAccountType =
  'asset' | 'liability' | 'equity' | 'income' | 'expense'

export type LedgerAccountSystemKey =
  | 'sales'
  | 'purchase'
  | 'cash'
  | 'bank'
  | 'customer_receivable'
  | 'supplier_payable'
  | 'input_gst'
  | 'output_gst'
  | 'stock_in_hand'
  | 'expenses'
  | 'cogs'
  | 'opening_balance'
  | 'stock_adjustment'
  | 'rcm_gst_payable'
  | 'cheques_in_hand'
  | 'cheques_issued'
  | 'owner_capital'
  | 'owner_drawings'
  | 'cash_difference'
  | 'loan_interest'
  | 'loan_charges'
  | 'manufacturing_cost'
  | 'tds_payable'
  | 'tcs_payable'

/** What a ledger added by the user is for. */
export type LedgerAccountGroup = 'bank' | 'loan' | 'expense' | 'income'

export type LedgerAccountRecord = {
  id: string
  companyId: string
  code: string
  name: string
  accountType: LedgerAccountType
  systemKey: LedgerAccountSystemKey | null
  isSystem: boolean
  accountGroup?: LedgerAccountGroup | null
  createdAt: Date
}

/** Cash, the built-in Bank ledger and every bank account that was added. */
export function isCashOrBankLedger(
  account: Pick<LedgerAccountRecord, 'systemKey' | 'accountGroup'>,
) {
  return (
    account.systemKey === 'cash' ||
    account.systemKey === 'bank' ||
    account.accountGroup === 'bank'
  )
}

export type SetupChartOfAccountsInput = {
  companyId: string
  businessType: BusinessType
}

export interface LedgerAccountRepository {
  listByCompanyId: (companyId: string) => Promise<Array<LedgerAccountRecord>>
  createMany: (
    accounts: Array<LedgerAccountRecord>,
  ) => Promise<Array<LedgerAccountRecord>>
  rename: (companyId: string, id: string, name: string) => Promise<void>
}

export class ChartAlreadySetupError extends DomainError {
  constructor(companyId: string) {
    super(`Chart of accounts already exists for company: ${companyId}`)
    this.name = 'ChartAlreadySetupError'
  }
}

type LedgerTemplate = {
  code: string
  name: string
  accountType: LedgerAccountType
  systemKey: LedgerAccountSystemKey
}

const sharedLedgers: Array<LedgerTemplate> = [
  { code: '1000', name: 'Cash', accountType: 'asset', systemKey: 'cash' },
  { code: '1010', name: 'Bank', accountType: 'asset', systemKey: 'bank' },
  {
    code: '1100',
    name: 'Customer Receivable',
    accountType: 'asset',
    systemKey: 'customer_receivable',
  },
  {
    code: '1200',
    name: 'Input GST',
    accountType: 'asset',
    systemKey: 'input_gst',
  },
  {
    code: '2000',
    name: 'Supplier Payable',
    accountType: 'liability',
    systemKey: 'supplier_payable',
  },
  {
    code: '2100',
    name: 'Output GST',
    accountType: 'liability',
    systemKey: 'output_gst',
  },
  {
    code: '3000',
    name: 'Opening Balance',
    accountType: 'equity',
    systemKey: 'opening_balance',
  },
  { code: '4000', name: 'Sales', accountType: 'income', systemKey: 'sales' },
  {
    code: '5000',
    name: 'Expenses',
    accountType: 'expense',
    systemKey: 'expenses',
  },
]

const inventoryLedgers: Array<LedgerTemplate> = [
  {
    code: '1300',
    name: 'Stock In Hand',
    accountType: 'asset',
    systemKey: 'stock_in_hand',
  },
  {
    code: '5100',
    name: 'Purchase',
    accountType: 'expense',
    systemKey: 'purchase',
  },
  {
    code: '5200',
    name: 'Cost of Goods Sold',
    accountType: 'expense',
    systemKey: 'cogs',
  },
  {
    code: '5300',
    name: 'Stock Adjustment',
    accountType: 'expense',
    systemKey: 'stock_adjustment',
  },
]

/**
 * Ledgers most companies never need. They are not part of a new chart and are
 * created by `ensureSystemLedger` the first time a posting uses them.
 */
const onDemandLedgers: Array<LedgerTemplate> = [
  {
    code: '2110',
    name: 'GST Payable (Reverse Charge)',
    accountType: 'liability',
    systemKey: 'rcm_gst_payable',
  },
  {
    code: '1020',
    name: 'Cheques in Hand',
    accountType: 'asset',
    systemKey: 'cheques_in_hand',
  },
  {
    code: '2010',
    name: 'Cheques Issued',
    accountType: 'liability',
    systemKey: 'cheques_issued',
  },
  {
    code: '3100',
    name: "Owner's Capital",
    accountType: 'equity',
    systemKey: 'owner_capital',
  },
  {
    code: '3110',
    name: "Owner's Drawings",
    accountType: 'equity',
    systemKey: 'owner_drawings',
  },
  {
    code: '5400',
    name: 'Cash Short & Excess',
    accountType: 'expense',
    systemKey: 'cash_difference',
  },
  {
    code: '5500',
    name: 'Loan Interest',
    accountType: 'expense',
    systemKey: 'loan_interest',
  },
  {
    code: '5510',
    name: 'Loan Charges',
    accountType: 'expense',
    systemKey: 'loan_charges',
  },
  {
    // Credited when labour and the like become part of a made item's cost.
    code: '5520',
    name: 'Manufacturing Cost Applied',
    accountType: 'expense',
    systemKey: 'manufacturing_cost',
  },
  {
    code: '2120',
    name: 'TDS Payable',
    accountType: 'liability',
    systemKey: 'tds_payable',
  },
  {
    code: '2130',
    name: 'TCS Payable',
    accountType: 'liability',
    systemKey: 'tcs_payable',
  },
]

function templatesForBusinessType(
  businessType: BusinessType,
): Array<LedgerTemplate> {
  if (businessType === 'services') {
    return sharedLedgers
  }

  return [...sharedLedgers, ...inventoryLedgers].sort((left, right) =>
    left.code.localeCompare(right.code),
  )
}

function accountsFromTemplates(
  companyId: string,
  templates: Array<LedgerTemplate>,
  takenCodes: Set<string>,
): Array<LedgerAccountRecord> {
  const createdAt = new Date()

  return templates.map((template) => {
    let code = template.code
    while (takenCodes.has(code)) {
      code = String(Number(code) + 1)
    }
    takenCodes.add(code)

    return {
      id: crypto.randomUUID(),
      companyId,
      code,
      name: template.name,
      accountType: template.accountType,
      systemKey: template.systemKey,
      isSystem: true,
      createdAt,
    }
  })
}

export async function setupDefaultChartOfAccounts(
  repository: LedgerAccountRepository,
  input: SetupChartOfAccountsInput,
): Promise<Array<LedgerAccountRecord>> {
  const existingAccounts = await repository.listByCompanyId(input.companyId)

  if (existingAccounts.length > 0) {
    throw new ChartAlreadySetupError(input.companyId)
  }

  return repository.createMany(
    accountsFromTemplates(
      input.companyId,
      templatesForBusinessType(input.businessType),
      new Set(),
    ),
  )
}

/**
 * Adds any default system ledger an existing company lacks (for example the
 * Opening Balance ledger, which companies set up before it existed do not
 * have). Returns the company's full chart.
 */
export async function ensureSystemLedgers(
  repository: LedgerAccountRepository,
  input: SetupChartOfAccountsInput,
): Promise<Array<LedgerAccountRecord>> {
  const existingAccounts = await repository.listByCompanyId(input.companyId)
  const existingKeys = new Set(
    existingAccounts.map((account) => account.systemKey),
  )
  const missing = templatesForBusinessType(input.businessType).filter(
    (template) => !existingKeys.has(template.systemKey),
  )

  if (missing.length === 0) {
    return existingAccounts
  }

  const created = await repository.createMany(
    accountsFromTemplates(
      input.companyId,
      missing,
      new Set(existingAccounts.map((account) => account.code)),
    ),
  )

  return [...existingAccounts, ...created]
}

export class UnknownSystemLedgerError extends DomainError {
  constructor(systemKey: string) {
    super(`No default ledger exists for system key: ${systemKey}`)
    this.name = 'UnknownSystemLedgerError'
  }
}

/**
 * Returns the company's ledger for `systemKey`, creating it from the default
 * template first when the company was set up before that ledger existed.
 */
export async function ensureSystemLedger(
  repository: LedgerAccountRepository,
  companyId: string,
  systemKey: LedgerAccountSystemKey,
): Promise<LedgerAccountRecord> {
  const existingAccounts = await repository.listByCompanyId(companyId)
  const existing = existingAccounts.find(
    (account) => account.systemKey === systemKey,
  )
  if (existing) {
    return existing
  }

  const template = [
    ...sharedLedgers,
    ...inventoryLedgers,
    ...onDemandLedgers,
  ].find((entry) => entry.systemKey === systemKey)
  if (!template) {
    throw new UnknownSystemLedgerError(systemKey)
  }

  try {
    const [created] = await repository.createMany(
      accountsFromTemplates(
        companyId,
        [template],
        new Set(existingAccounts.map((account) => account.code)),
      ),
    )
    return created
  } catch (error) {
    // Another request may have created it a moment ago (unique system key).
    const raced = (await repository.listByCompanyId(companyId)).find(
      (account) => account.systemKey === systemKey,
    )
    if (raced) {
      return raced
    }
    throw error
  }
}

export class LedgerNameTakenError extends DomainError {
  constructor(name: string) {
    super(`"${name}" is already used. Choose another name.`)
    this.name = 'LedgerNameTakenError'
  }
}

const GROUP_LEDGERS: Record<
  LedgerAccountGroup,
  { firstCode: number; accountType: LedgerAccountType }
> = {
  bank: { firstCode: 1030, accountType: 'asset' },
  loan: { firstCode: 2200, accountType: 'liability' },
  expense: { firstCode: 5600, accountType: 'expense' },
  income: { firstCode: 4600, accountType: 'income' },
}

/** Reports and exports tell ledgers apart by name, so names stay unique. */
export function assertLedgerNameFree(
  accounts: Array<LedgerAccountRecord>,
  name: string,
  exceptId?: string,
) {
  const wanted = name.trim().toLowerCase()
  if (
    accounts.some(
      (account) =>
        account.id !== exceptId && account.name.trim().toLowerCase() === wanted,
    )
  ) {
    throw new LedgerNameTakenError(name.trim())
  }
}

/** Adds a ledger for a bank account, a loan or an expense category. */
export async function createGroupLedger(
  repository: LedgerAccountRepository,
  input: { companyId: string; group: LedgerAccountGroup; name: string },
): Promise<LedgerAccountRecord> {
  const accounts = await repository.listByCompanyId(input.companyId)
  assertLedgerNameFree(accounts, input.name)
  const taken = new Set(accounts.map((account) => account.code))
  const { firstCode, accountType } = GROUP_LEDGERS[input.group]
  let code = firstCode
  while (taken.has(String(code))) code += 1
  const [created] = await repository.createMany([
    {
      id: crypto.randomUUID(),
      companyId: input.companyId,
      code: String(code),
      name: input.name.trim(),
      accountType,
      systemKey: null,
      isSystem: false,
      accountGroup: input.group,
      createdAt: new Date(),
    },
  ])
  return created
}

export async function listLedgerAccountsByCompany(
  repository: LedgerAccountRepository,
  companyId: string,
): Promise<Array<LedgerAccountRecord>> {
  const accounts = await repository.listByCompanyId(companyId)

  return [...accounts].sort((left, right) =>
    left.code.localeCompare(right.code),
  )
}
