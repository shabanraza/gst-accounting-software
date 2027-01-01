import { z } from 'zod'

/**
 * A half-finished sale or purchase: only what was typed on the form. A draft
 * posts nothing and takes no document number.
 */
export type VoucherDraftKind = 'sales' | 'purchase'

const text = z.string().max(5000)

const draftLineSchema = z.looseObject({
  key: z.string(),
  itemId: z.string(),
  quantity: z.string(),
  rate: z.string(),
})

/** Loose, so a field added to the form later is carried along. */
export const draftFormSchema = z
  .looseObject({
    partyId: text.optional(),
    lines: z.array(draftLineSchema).max(500),
    payments: z.array(z.record(z.string(), z.unknown())).max(10).optional(),
  })
  .refine((form) => JSON.stringify(form).length <= 300_000, {
    message: 'This bill is too large to save as a draft.',
  })

export type VoucherDraftForm = z.infer<typeof draftFormSchema>

export type VoucherDraftRecord = {
  id: string
  companyId: string
  kind: VoucherDraftKind
  /** Shown in the list of drafts. */
  partyName: string
  totalAmount: string
  form: VoucherDraftForm
  createdAt: Date
  updatedAt: Date
}

export interface VoucherDraftRepository {
  /** Newest first. */
  list: (
    companyId: string,
    kind: VoucherDraftKind,
  ) => Promise<Array<VoucherDraftRecord>>
  find: (companyId: string, id: string) => Promise<VoucherDraftRecord | null>
  /** Creates or rewrites; null when the id belongs to another draft. */
  save: (draft: VoucherDraftRecord) => Promise<VoucherDraftRecord | null>
  /** False when there was no such draft. */
  remove: (
    companyId: string,
    id: string,
    kind: VoucherDraftKind,
  ) => Promise<boolean>
}
