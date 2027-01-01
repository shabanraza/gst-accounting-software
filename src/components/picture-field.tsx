import * as React from 'react'
import { ImagePlusIcon, Trash2Icon } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button.tsx'
import { Label } from '#/components/ui/label.tsx'
import { shrinkPicture } from '#/lib/picture-upload.ts'

/** One picture: shows it, and lets it be replaced or removed. */
export function PictureField({
  id,
  label,
  src,
  maxSide,
  type,
  disabled,
  onPick,
  onRemove,
}: {
  id: string
  label: string
  src: string | null | undefined
  maxSide: number
  type: 'image/png' | 'image/jpeg'
  disabled?: boolean
  onPick: (picture: { contentBase64: string; dataUrl: string }) => void
  onRemove: () => void
}) {
  const input = React.useRef<HTMLInputElement>(null)

  async function pick(file: File | undefined) {
    if (!file) return
    try {
      onPick(await shrinkPicture(file, maxSide, type))
    } catch {
      toast.error('Could not read this picture')
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-sm" htmlFor={id}>
        {label}
      </Label>
      <div className="flex flex-wrap items-center gap-2">
        {src ? (
          <img
            alt={label}
            className="h-16 max-w-48 rounded-md border bg-white object-contain"
            src={src}
          />
        ) : null}
        <input
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          disabled={disabled}
          id={id}
          onChange={(event) => {
            void pick(event.target.files?.[0])
            // Choosing the same file again must fire again.
            event.target.value = ''
          }}
          ref={input}
          tabIndex={-1}
          type="file"
        />
        <Button
          disabled={disabled}
          onClick={() => input.current?.click()}
          type="button"
          variant="outline"
        >
          <ImagePlusIcon data-icon="inline-start" />
          {src ? 'Change' : 'Upload'}
        </Button>
        {src ? (
          <Button
            aria-label={`Remove ${label.toLowerCase()}`}
            disabled={disabled}
            onClick={onRemove}
            size="icon"
            type="button"
            variant="ghost"
          >
            <Trash2Icon />
          </Button>
        ) : null}
      </div>
    </div>
  )
}
