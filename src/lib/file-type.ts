import { DomainError } from '#/lib/domain-error.ts'

export type FileType =
  | 'image/png'
  | 'image/jpeg'
  | 'image/webp'
  | 'image/gif'
  | 'image/heic'
  | 'application/pdf'

function startsWith(body: Uint8Array, signature: string, offset = 0) {
  return [...signature].every(
    (char, index) => body[offset + index] === char.charCodeAt(0),
  )
}

/**
 * The type the bytes really are; what the sender claims is never trusted.
 * SVG and HTML are not in the list, so they are never stored or served.
 */
export function sniffFileType(body: Uint8Array): FileType | null {
  if (startsWith(body, '\x89PNG\r\n\x1a\n')) return 'image/png'
  if (startsWith(body, '\xff\xd8\xff')) return 'image/jpeg'
  if (startsWith(body, 'RIFF') && startsWith(body, 'WEBP', 8)) {
    return 'image/webp'
  }
  if (startsWith(body, 'GIF87a') || startsWith(body, 'GIF89a')) {
    return 'image/gif'
  }
  if (startsWith(body, '%PDF-')) return 'application/pdf'
  if (
    ['heic', 'heix', 'mif1', 'heif'].some((brand) =>
      startsWith(body, `ftyp${brand}`, 4),
    )
  ) {
    return 'image/heic'
  }
  return null
}

/** For pictures shown in the app and on invoices. */
export function assertImage(body: Uint8Array, maxBytes: number) {
  const type = sniffFileType(body)
  if (type !== 'image/png' && type !== 'image/jpeg' && type !== 'image/webp') {
    throw new DomainError('Choose a PNG, JPG or WebP picture')
  }
  if (body.byteLength > maxBytes) {
    throw new DomainError('This picture is too large')
  }
  return type
}

export function base64ToBytes(base64: string): Uint8Array {
  let binary: string
  try {
    binary = atob(base64)
  } catch {
    throw new DomainError('The file could not be read')
  }
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

export function bytesToBase64(body: Uint8Array) {
  let binary = ''
  for (const byte of body) binary += String.fromCharCode(byte)
  return btoa(binary)
}

export function bytesToDataUrl(body: Uint8Array, type: string) {
  return `data:${type};base64,${bytesToBase64(body)}`
}
