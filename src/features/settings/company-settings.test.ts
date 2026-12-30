import { describe, expect, test } from 'vitest'

import {
  companySettingsPatchSchema,
  defaultCompanySettings,
  documentPrefix,
  readCompanySettings,
  updateCompanySettings,
} from '#/features/settings/company-settings.ts'
import { InMemoryCompanySettingsRepository } from '#/features/settings/company-settings-store.ts'

const companyId = crypto.randomUUID()

describe('company settings', () => {
  test('a company that saved nothing gets the defaults', () => {
    expect(readCompanySettings(undefined)).toEqual(defaultCompanySettings)
    expect(readCompanySettings({})).toEqual(defaultCompanySettings)
  })

  test('one unreadable value does not lose the others', () => {
    expect(
      readCompanySettings({ showProfit: true, defaultPaymentTermsDays: 'x' }),
    ).toEqual({ ...defaultCompanySettings, showProfit: true })
  })

  test('changes one switch and one prefix, keeping the rest per company', async () => {
    const repository = new InMemoryCompanySettingsRepository()
    await updateCompanySettings(
      repository,
      companyId,
      companySettingsPatchSchema.parse({
        blockNegativeStock: false,
        prefixes: { receipt: ' rec ' },
      }),
    )
    const saved = await repository.find(companyId)
    expect(saved.blockNegativeStock).toBe(false)
    expect(saved.prefixes).toEqual({
      ...defaultCompanySettings.prefixes,
      receipt: 'REC',
    })
    expect(await repository.find(crypto.randomUUID())).toEqual(
      defaultCompanySettings,
    )
    expect(await documentPrefix(repository, companyId, 'receipt')).toBe('REC')
    expect(await documentPrefix(undefined, companyId, 'receipt')).toBe('RCT')
  })

  test('refuses a shared or unusable prefix', async () => {
    const repository = new InMemoryCompanySettingsRepository()
    await expect(
      updateCompanySettings(repository, companyId, {
        prefixes: { receipt: 'PAY' },
      }),
    ).rejects.toThrow('cannot share the prefix PAY')
    expect(
      companySettingsPatchSchema.safeParse({ prefixes: { sales: 'A B' } })
        .success,
    ).toBe(false)
  })
})
