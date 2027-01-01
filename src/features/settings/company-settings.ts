import { z } from 'zod'

import { SERIES_MAX_LENGTH } from '#/features/sales/invoice-number.ts'
import { DomainError } from '#/lib/domain-error.ts'

/** Documents whose number prefix a company can choose. */
export const numberedDocuments = [
  'sales',
  'credit_note',
  'debit_note',
  'receipt',
  'payment',
] as const

export type NumberedDocument = (typeof numberedDocuments)[number]

export const defaultPrefixes: Record<NumberedDocument, string> = {
  sales: 'INV',
  credit_note: 'CN',
  debit_note: 'DN',
  receipt: 'RCT',
  payment: 'PAY',
}

export type CompanySettings = {
  /** Refuse a sale of more than is in stock. */
  blockNegativeStock: boolean
  showLastPrices: boolean
  showProfit: boolean
  useDueDates: boolean
  roundOffTotals: boolean
  /** TDS on purchases and TCS on sales can be added to bills. */
  useTdsTcs: boolean
  /** Credit days a new party starts with. */
  defaultPaymentTermsDays: number
  prefixes: Record<NumberedDocument, string>
}

export const defaultCompanySettings: CompanySettings = {
  blockNegativeStock: true,
  showLastPrices: true,
  showProfit: false,
  useDueDates: true,
  roundOffTotals: false,
  useTdsTcs: false,
  defaultPaymentTermsDays: 30,
  prefixes: defaultPrefixes,
}

export function prefixProblem(value: string): string | null {
  const text = value.trim()
  if (!text) return 'Enter a prefix'
  if (text.length > SERIES_MAX_LENGTH) {
    return `Use at most ${SERIES_MAX_LENGTH} characters`
  }
  return /^[A-Za-z0-9/-]+$/.test(text)
    ? null
    : 'Use only letters, digits, - and /'
}

const prefixSchema = z
  .string()
  .superRefine((value, context) => {
    const message = prefixProblem(value)
    if (message) context.addIssue({ code: 'custom', message })
  })
  .transform((value) => value.trim().toUpperCase())

export const companySettingsPatchSchema = z
  .object({
    blockNegativeStock: z.boolean(),
    showLastPrices: z.boolean(),
    showProfit: z.boolean(),
    useDueDates: z.boolean(),
    roundOffTotals: z.boolean(),
    useTdsTcs: z.boolean(),
    defaultPaymentTermsDays: z.number().int().min(0).max(365),
    prefixes: z
      .object({
        sales: prefixSchema,
        credit_note: prefixSchema,
        debit_note: prefixSchema,
        receipt: prefixSchema,
        payment: prefixSchema,
      })
      .partial(),
  })
  .partial()

export type CompanySettingsPatch = z.infer<typeof companySettingsPatchSchema>

/** Saved settings over the defaults; anything missing or unreadable falls back. */
export function readCompanySettings(stored: unknown): CompanySettings {
  const saved =
    typeof stored === 'object' && stored !== null
      ? (stored as Record<string, unknown>)
      : {}
  const pick = <TKey extends keyof CompanySettings>(key: TKey) => {
    const parsed = companySettingsPatchSchema.safeParse({ [key]: saved[key] })
    return parsed.success ? parsed.data[key] : undefined
  }
  return {
    blockNegativeStock:
      pick('blockNegativeStock') ?? defaultCompanySettings.blockNegativeStock,
    showLastPrices:
      pick('showLastPrices') ?? defaultCompanySettings.showLastPrices,
    showProfit: pick('showProfit') ?? defaultCompanySettings.showProfit,
    useDueDates: pick('useDueDates') ?? defaultCompanySettings.useDueDates,
    roundOffTotals:
      pick('roundOffTotals') ?? defaultCompanySettings.roundOffTotals,
    useTdsTcs: pick('useTdsTcs') ?? defaultCompanySettings.useTdsTcs,
    defaultPaymentTermsDays:
      pick('defaultPaymentTermsDays') ??
      defaultCompanySettings.defaultPaymentTermsDays,
    prefixes: { ...defaultPrefixes, ...pick('prefixes') },
  }
}

export interface CompanySettingsRepository {
  find: (companyId: string) => Promise<CompanySettings>
  save: (
    companyId: string,
    settings: CompanySettings,
  ) => Promise<CompanySettings>
}

/** What posting code needs; left out, the defaults apply. */
export type CompanySettingsReader = Pick<CompanySettingsRepository, 'find'>

export class DuplicatePrefixError extends DomainError {
  constructor(prefix: string) {
    super(`Two documents cannot share the prefix ${prefix}.`)
    this.name = 'DuplicatePrefixError'
  }
}

export async function updateCompanySettings(
  repository: CompanySettingsRepository,
  companyId: string,
  patch: CompanySettingsPatch,
): Promise<{ before: CompanySettings; after: CompanySettings }> {
  const before = await repository.find(companyId)
  const after: CompanySettings = {
    ...before,
    ...patch,
    prefixes: { ...before.prefixes, ...patch.prefixes },
  }
  const seen = new Set<string>()
  for (const prefix of Object.values(after.prefixes)) {
    if (seen.has(prefix)) throw new DuplicatePrefixError(prefix)
    seen.add(prefix)
  }
  return { before, after: await repository.save(companyId, after) }
}

/** The prefix a document is numbered with. */
export async function documentPrefix(
  settings: CompanySettingsReader | undefined,
  companyId: string,
  document: NumberedDocument,
): Promise<string> {
  return settings
    ? (await settings.find(companyId)).prefixes[document]
    : defaultPrefixes[document]
}
