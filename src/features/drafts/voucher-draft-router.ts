import { TRPCError } from '@trpc/server'
import { z } from 'zod'

import { draftFormSchema } from '#/features/drafts/voucher-draft-service.ts'
import { capabilityProcedure } from '#/integrations/trpc/company-procedures.ts'

import type { TRPCRouterRecord } from '@trpc/server'
import type {
  VoucherDraftKind,
  VoucherDraftRepository,
} from '#/features/drafts/voucher-draft-service.ts'

const idInput = z.object({
  companyId: z.string().uuid(),
  id: z.string().uuid(),
})

const saveInput = z.object({
  companyId: z.string().uuid(),
  id: z.string().uuid().optional(),
  partyName: z.string().max(200),
  totalAmount: z.string().max(30),
  form: draftFormSchema,
})

export const createVoucherDraftRouter = (drafts: VoucherDraftRepository) => {
  async function save(kind: VoucherDraftKind, input: z.infer<typeof saveInput>) {
    const now = new Date()
    const saved = await drafts.save({
      ...input,
      id: input.id ?? crypto.randomUUID(),
      kind,
      createdAt: now,
      updatedAt: now,
    })
    if (!saved) throw new TRPCError({ code: 'NOT_FOUND' })
    return saved
  }
  const remove = async (
    kind: VoucherDraftKind,
    input: z.infer<typeof idInput>,
  ) => ({ removed: await drafts.remove(input.companyId, input.id, kind) })

  return {
    list: capabilityProcedure('view')
      .input(
        z.object({
          companyId: z.string().uuid(),
          kind: z.enum(['sales', 'purchase']),
        }),
      )
      .query(async ({ input }) =>
        (await drafts.list(input.companyId, input.kind)).map(
          ({ form: _form, ...draft }) => draft,
        ),
      ),
    get: capabilityProcedure('view')
      .input(idInput)
      .query(async ({ input }) => {
        const draft = await drafts.find(input.companyId, input.id)
        if (!draft) throw new TRPCError({ code: 'NOT_FOUND' })
        return draft
      }),
    saveSale: capabilityProcedure('post_sales')
      .input(saveInput)
      .mutation(({ input }) => save('sales', input)),
    savePurchase: capabilityProcedure('post_purchase')
      .input(saveInput)
      .mutation(({ input }) => save('purchase', input)),
    deleteSale: capabilityProcedure('post_sales')
      .input(idInput)
      .mutation(({ input }) => remove('sales', input)),
    deletePurchase: capabilityProcedure('post_purchase')
      .input(idInput)
      .mutation(({ input }) => remove('purchase', input)),
  } satisfies TRPCRouterRecord
}
