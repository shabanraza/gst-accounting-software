/** Small sample uploads, made in memory. */
import { crc32, deflateSync } from 'node:zlib'

function chunk(type: string, data: Buffer) {
  const body = Buffer.concat([Buffer.from(type), data])
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const check = Buffer.alloc(4)
  check.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, check])
}

function picture(width: number, height: number) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 6, 0, 0, 0], 8)
  const rows = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      rows.set([x % 256, y % 256, 160, 255], y * (width * 4 + 1) + 1 + x * 4)
    }
  }
  return Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

export const png = {
  name: 'sample.png',
  mimeType: 'image/png',
  buffer: picture(300, 100),
}

export const pdf = {
  name: 'supplier-bill.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.4\n% sample\n%%EOF\n'),
}

/** Claims to be a picture; the bytes say otherwise. */
export const notAPicture = {
  name: 'fake.png',
  mimeType: 'image/png',
  buffer: Buffer.from('<svg onload="alert(1)"></svg>'),
}
