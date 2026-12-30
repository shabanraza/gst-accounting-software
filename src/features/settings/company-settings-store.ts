import { eq } from 'drizzle-orm'

import { getDb } from '#/db/client.ts'
import * as schema from '#/db/schema.ts'
import { readCompanySettings } from '#/features/settings/company-settings.ts'

import type { AppDatabase } from '#/db/client.ts'
import type {
  CompanySettings,
  CompanySettingsRepository,
} from '#/features/settings/company-settings.ts'

export class InMemoryCompanySettingsRepository implements CompanySettingsRepository {
  private readonly saved = new Map<string, CompanySettings>()

  async find(companyId: string) {
    return readCompanySettings(this.saved.get(companyId))
  }

  async save(companyId: string, settings: CompanySettings) {
    this.saved.set(companyId, settings)
    return settings
  }
}

export class DrizzleCompanySettingsRepository implements CompanySettingsRepository {
  constructor(private readonly database: AppDatabase) {}

  async find(companyId: string) {
    const rows = await this.database
      .select({ settings: schema.companySettings.settings })
      .from(schema.companySettings)
      .where(eq(schema.companySettings.companyId, companyId))
      .limit(1)
    return readCompanySettings(rows.at(0)?.settings)
  }

  async save(companyId: string, settings: CompanySettings) {
    const updatedAt = new Date()
    await this.database
      .insert(schema.companySettings)
      .values({ companyId, settings, updatedAt })
      .onConflictDoUpdate({
        target: schema.companySettings.companyId,
        set: { settings, updatedAt },
      })
    return settings
  }
}

export function createCompanySettingsRepository(): CompanySettingsRepository {
  const database = getDb()
  return database
    ? new DrizzleCompanySettingsRepository(database)
    : new InMemoryCompanySettingsRepository()
}

export const companySettingsRepository = createCompanySettingsRepository()
