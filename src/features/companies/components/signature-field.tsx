import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'

import { PictureField } from '#/components/picture-field.tsx'
import { toastActionError } from '#/features/app-shell/form-error.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { useTRPC } from '#/integrations/trpc/react.ts'

/** The signature printed on invoices; saved as soon as it is chosen. */
export function SignatureField() {
  const trpc = useTRPC()
  const { companyId, company, capabilities, refresh } = useWorkspace()
  const onError = (error: unknown) =>
    toastActionError(error, 'Signature not saved')
  const onSuccess = async () => {
    await refresh()
    toast.success('Signature saved')
  }
  const upload = useMutation(
    trpc.signature.set.mutationOptions({ onSuccess, onError }),
  )
  const remove = useMutation(
    trpc.signature.remove.mutationOptions({ onSuccess, onError }),
  )

  return (
    <PictureField
      disabled={
        !capabilities.includes('manage_company') ||
        upload.isPending ||
        remove.isPending
      }
      id="company-signature"
      label="Signature"
      maxSide={480}
      onPick={({ contentBase64 }) => {
        if (companyId) upload.mutate({ companyId, contentBase64 })
      }}
      onRemove={() => {
        if (companyId) remove.mutate({ companyId })
      }}
      src={company?.signatureImage}
      type="image/png"
    />
  )
}
