import { ensureSystemLedger } from '#/features/accounting/chart-of-accounts.ts'
import {
  InvalidWithholdingError,
  hasWithholding,
} from '#/features/tax-withholding/withholding.ts'

import type { LedgerAccountRepository } from '#/features/accounting/chart-of-accounts.ts'
import type { CompanySettingsReader } from '#/features/settings/company-settings.ts'

/**
 * A new rate needs the switch in settings. A bill that already carries the tax
 * can still be edited after the switch is turned off.
 */
export async function assertWithholdingAllowed(
  settings: CompanySettingsReader | undefined,
  companyId: string,
  rate: string | undefined,
  replacedRate: string | undefined,
) {
  if (!hasWithholding(rate) || hasWithholding(replacedRate)) return
  if (!(await settings?.find(companyId))?.useTdsTcs) {
    throw new InvalidWithholdingError(
      'Turn on TDS and TCS in settings before adding it to a bill.',
    )
  }
}

/** The payable ledger the tax posts to, when the rate takes anything. */
export async function withholdingAccountId(
  ledgers: LedgerAccountRepository | undefined,
  companyId: string,
  systemKey: 'tds_payable' | 'tcs_payable',
  rate: string | undefined,
) {
  if (!hasWithholding(rate)) return undefined
  if (!ledgers) throw new Error('Ledgers are needed to post TDS or TCS')
  return (await ensureSystemLedger(ledgers, companyId, systemKey)).id
}
