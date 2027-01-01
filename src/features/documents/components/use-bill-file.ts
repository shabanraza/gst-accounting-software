import * as React from 'react'
import { useMutation } from '@tanstack/react-query'

import { toastActionError } from '#/features/app-shell/form-error.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { bytesToBase64 } from '#/lib/file-type.ts'

/** The photo or PDF picked on a voucher, uploaded once the voucher is saved. */
export function useBillFile() {
  const trpc = useTRPC()
  const [file, setFile] = React.useState<File | null>(null)
  const purchase = useMutation(
    trpc.documents.uploadAttachment.mutationOptions(),
  )
  const sale = useMutation(
    trpc.documents.uploadSaleAttachment.mutationOptions(),
  )

  async function attach(
    kind: 'sales' | 'purchase',
    companyId: string,
    documentId: string,
  ) {
    if (!file) return
    // The voucher is already saved: a failed upload must not read as a failed save.
    try {
      const contentBase64 = bytesToBase64(
        new Uint8Array(await file.arrayBuffer()),
      )
      if (kind === 'sales') {
        await sale.mutateAsync({
          companyId,
          invoiceId: documentId,
          originalFilename: file.name,
          contentBase64,
        })
      } else {
        await purchase.mutateAsync({
          companyId,
          linkedDocumentType: 'purchase_bill',
          linkedDocumentId: documentId,
          originalFilename: file.name,
          contentType: file.type || 'application/octet-stream',
          contentBase64,
        })
      }
    } catch (error) {
      toastActionError(error, 'Bill saved, but the file was not attached')
    }
    setFile(null)
  }

  return {
    file,
    setFile,
    attach,
    isPending: purchase.isPending || sale.isPending,
  }
}
