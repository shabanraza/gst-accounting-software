import { DomainError } from '#/lib/domain-error.ts'

import type { VoucherDraftKind } from '#/features/drafts/voucher-draft-service.ts'
import type { PostingRepositories } from '#/features/accounting/posting-transaction.ts'

export class DraftAlreadyUsedError extends DomainError {
  constructor() {
    super('This draft was already saved or deleted.')
    this.name = 'DraftAlreadyUsedError'
  }
}

/**
 * Removes the draft a bill was finished from, inside the posting transaction,
 * so one draft cannot become two bills.
 */
export async function consumeDraft(
  tx: PostingRepositories,
  companyId: string,
  draftId: string | undefined,
  kind: VoucherDraftKind,
) {
  if (!draftId) return
  if (!(await tx.drafts?.remove(companyId, draftId, kind))) {
    throw new DraftAlreadyUsedError()
  }
}

/** Checked before posting too, for stores that cannot roll back. */
export async function assertDraftUnused(
  tx: PostingRepositories,
  companyId: string,
  draftId: string | undefined,
) {
  if (draftId && !(await tx.drafts?.find(companyId, draftId))) {
    throw new DraftAlreadyUsedError()
  }
}
