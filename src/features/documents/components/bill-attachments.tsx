import { skipToken, useMutation, useQuery } from '@tanstack/react-query'
import { PaperclipIcon } from 'lucide-react'

import { Button } from '#/components/ui/button.tsx'
import { toastActionError } from '#/features/app-shell/form-error.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'

function saveFile(file: {
  filename: string
  contentType: string
  contentBase64: string
}) {
  const bytes = Uint8Array.from(atob(file.contentBase64), (char) =>
    char.charCodeAt(0),
  )
  const url = URL.createObjectURL(
    new Blob([bytes], { type: file.contentType }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = file.filename
  link.click()
  URL.revokeObjectURL(url)
}

/** Files kept with a sale or purchase; renders nothing when there are none. */
export function BillAttachments({
  companyId,
  kind,
  documentId,
}: {
  companyId: string
  kind: 'sales' | 'purchase'
  documentId: string
}) {
  const trpc = useTRPC()
  const saleFiles = useQuery(
    trpc.documents.listSaleAttachments.queryOptions(
      kind === 'sales' ? { companyId, invoiceId: documentId } : skipToken,
    ),
  )
  const billFiles = useQuery(
    trpc.documents.listAttachments.queryOptions(
      kind === 'purchase' ? { companyId, billId: documentId } : skipToken,
    ),
  )
  const files = kind === 'sales' ? saleFiles : billFiles
  const download = useMutation(
    trpc.documents.downloadAttachment.mutationOptions({
      onSuccess: saveFile,
      onError: (error) => toastActionError(error, 'Could not download'),
    }),
  )

  if (!files.data?.length) return null

  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">Attachments</h3>
      <div className="flex flex-wrap gap-2">
        {files.data.map((file) => (
          <Button
            disabled={download.isPending}
            key={file.id}
            onClick={() => download.mutate({ companyId, id: file.id })}
            type="button"
            variant="outline"
          >
            <PaperclipIcon data-icon="inline-start" />
            <span className="max-w-60 truncate">{file.originalFilename}</span>
          </Button>
        ))}
      </div>
    </section>
  )
}
