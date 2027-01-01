import { InMemoryObjectStorageAdapter } from '#/features/documents/document-attachment-service.ts'
import type { ObjectStorageAdapter } from '#/features/documents/document-attachment-service.ts'
import { DomainError } from '#/lib/domain-error.ts'

/** The slice of an R2 bucket binding that attachments use. */
export type R2Bucket = {
  put: (
    key: string,
    body: Uint8Array,
    options?: { httpMetadata: { contentType: string } },
  ) => Promise<unknown>
  get: (
    key: string,
  ) => Promise<{ arrayBuffer: () => Promise<ArrayBuffer> } | null>
  delete: (key: string) => Promise<unknown>
}

export function createR2ObjectStorage(bucket: R2Bucket): ObjectStorageAdapter {
  return {
    async putObject({ key, body, contentType }) {
      await bucket.put(key, body, { httpMetadata: { contentType } })
      return { key }
    },
    async getObject(key) {
      const object = await bucket.get(key)
      return object ? new Uint8Array(await object.arrayBuffer()) : null
    },
    async deleteObject(key) {
      await bucket.delete(key)
    },
  }
}

let memory: InMemoryObjectStorageAdapter | undefined

/** R2 (`ATTACHMENTS` in wrangler.jsonc); memory only outside production. */
export async function getAttachmentStorage(): Promise<ObjectStorageAdapter> {
  let bucket: R2Bucket | undefined
  try {
    const { env } = await import('cloudflare:workers')
    bucket = (env as { ATTACHMENTS?: R2Bucket }).ATTACHMENTS
  } catch {
    bucket = undefined
  }
  if (bucket) return createR2ObjectStorage(bucket)
  if (process.env.NODE_ENV === 'production') {
    throw new DomainError('File storage is not set up yet')
  }
  return (memory ??= new InMemoryObjectStorageAdapter())
}
