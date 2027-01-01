import { bytesToBase64 } from '#/lib/file-type.ts'

/**
 * Shrinks a chosen picture in the browser, so phone photos upload quickly.
 * PNG keeps a signature's transparent background.
 */
export async function shrinkPicture(
  file: File,
  maxSide: number,
  type: 'image/png' | 'image/jpeg',
) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext('2d')!
  if (type === 'image/jpeg') {
    // JPEG has no transparency; without this it turns black.
    context.fillStyle = 'white'
    context.fillRect(0, 0, canvas.width, canvas.height)
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, type, 0.82),
  )
  if (!blob) throw new Error('Could not read this picture')
  const contentBase64 = bytesToBase64(new Uint8Array(await blob.arrayBuffer()))
  return { contentBase64, dataUrl: `data:${type};base64,${contentBase64}` }
}
