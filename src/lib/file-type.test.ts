import { describe, expect, it } from 'vitest'

import {
  assertImage,
  base64ToBytes,
  bytesToDataUrl,
  sniffFileType,
} from '#/lib/file-type.ts'

const bytes = (...values: Array<number | string>) =>
  Uint8Array.from(
    values.flatMap((value) =>
      typeof value === 'number'
        ? [value]
        : [...value].map((char) => char.charCodeAt(0)),
    ),
  )

describe('file types', () => {
  it('reads the type from the bytes', () => {
    expect(sniffFileType(bytes(0x89, 'PNG', 13, 10, 26, 10))).toBe('image/png')
    expect(sniffFileType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg')
    expect(sniffFileType(bytes('RIFF', 0, 0, 0, 0, 'WEBP'))).toBe('image/webp')
    expect(sniffFileType(bytes('GIF89a'))).toBe('image/gif')
    expect(sniffFileType(bytes('%PDF-1.7'))).toBe('application/pdf')
    expect(sniffFileType(bytes(0, 0, 0, 24, 'ftypheic'))).toBe('image/heic')
    expect(sniffFileType(bytes('<svg xmlns="x">'))).toBeNull()
    expect(sniffFileType(bytes('<html>'))).toBeNull()
  })

  it('accepts only PNG, JPEG and WebP pictures within the limit', () => {
    expect(assertImage(bytes(0xff, 0xd8, 0xff), 10)).toBe('image/jpeg')
    expect(() => assertImage(bytes('<svg>'), 100)).toThrow('PNG, JPG or WebP')
    expect(() => assertImage(bytes('%PDF-1.7'), 100)).toThrow(
      'PNG, JPG or WebP',
    )
    expect(() => assertImage(bytes(0xff, 0xd8, 0xff, 1), 3)).toThrow(
      'too large',
    )
  })

  it('round-trips base64', () => {
    expect([...base64ToBytes('AQID')]).toEqual([1, 2, 3])
    expect(bytesToDataUrl(bytes(1, 2, 3), 'image/png')).toBe(
      'data:image/png;base64,AQID',
    )
    expect(() => base64ToBytes('***')).toThrow('could not be read')
  })
})
