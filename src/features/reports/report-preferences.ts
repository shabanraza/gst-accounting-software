import { catalogReport } from '#/features/reports/report-catalog.ts'

import type { CatalogReportId } from '#/features/reports/report-catalog.ts'

const MAX_RECENT = 8

const storageKey = (companyId: string, list: 'favourite' | 'recent') =>
  `reports:${companyId}:${list}`

function read(key: string): Array<CatalogReportId> {
  if (typeof localStorage === 'undefined') return []
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    // Drops names of reports that no longer exist.
    return Array.isArray(parsed)
      ? parsed.flatMap((id) => catalogReport(String(id))?.id ?? [])
      : []
  } catch {
    return []
  }
}

function write(key: string, ids: Array<CatalogReportId>) {
  try {
    localStorage.setItem(key, JSON.stringify(ids))
  } catch {
    // Private windows can refuse storage; the report itself still works.
  }
}

export const readFavourites = (companyId: string) =>
  read(storageKey(companyId, 'favourite'))
export const readRecent = (companyId: string) =>
  read(storageKey(companyId, 'recent'))

/** Adds or removes the star and returns the new list. */
export function toggleFavourite(companyId: string, id: CatalogReportId) {
  const current = readFavourites(companyId)
  const next = current.includes(id)
    ? current.filter((entry) => entry !== id)
    : [...current, id]
  write(storageKey(companyId, 'favourite'), next)
  return next
}

export function trackRecent(companyId: string, id: CatalogReportId) {
  write(
    storageKey(companyId, 'recent'),
    [id, ...readRecent(companyId).filter((entry) => entry !== id)].slice(
      0,
      MAX_RECENT,
    ),
  )
}
