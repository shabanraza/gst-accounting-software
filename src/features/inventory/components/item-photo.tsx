import * as React from 'react'
import { skipToken, useQuery } from '@tanstack/react-query'

import { PictureField } from '#/components/picture-field.tsx'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { cn } from '#/lib/utils.ts'

import type { ItemRecord } from '#/features/inventory/item-service.ts'

/** The saved photo as a data URL, fetched only for items that have one. */
function useItemPhoto(item: ItemRecord | null | undefined, wanted = true) {
  const trpc = useTRPC()
  const { companyId, isReady } = useWorkspace()
  const query = useQuery({
    ...trpc.itemPhotos.get.queryOptions(
      wanted && item?.photoKey && companyId && isReady
        ? { companyId, itemId: item.id }
        : skipToken,
    ),
    // A new photo gets a new key, and saving one invalidates this.
    staleTime: Infinity,
  })
  return item?.photoKey ? (query.data?.dataUrl ?? null) : null
}

/** Nothing for an item without a photo. Loads when it scrolls into view. */
export function ItemThumbnail({
  item,
  className,
}: {
  item: ItemRecord
  className?: string
}) {
  const ref = React.useRef<HTMLSpanElement>(null)
  const [seen, setSeen] = React.useState(false)
  const hasPhoto = Boolean(item.photoKey)
  React.useEffect(() => {
    const element = ref.current
    if (!element || !hasPhoto) return
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setSeen(true)
        observer.disconnect()
      }
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [hasPhoto])
  const src = useItemPhoto(item, seen)

  if (!hasPhoto) return null
  return (
    <span
      className={cn(
        'inline-block size-8 shrink-0 overflow-hidden rounded-md bg-muted',
        className,
      )}
      ref={ref}
    >
      {src ? <img alt="" className="size-full object-cover" src={src} /> : null}
    </span>
  )
}

/** `undefined`: unchanged. `null`: to be removed. */
export type ItemPhotoDraft =
  { contentBase64: string; dataUrl: string } | null | undefined

/** The photo on the item form; it is saved together with the item. */
export function ItemPhotoField({
  item,
  value,
  onChange,
}: {
  item: ItemRecord | null | undefined
  value: ItemPhotoDraft
  onChange: (value: ItemPhotoDraft) => void
}) {
  const saved = useItemPhoto(item)
  return (
    <PictureField
      id="item-photo"
      label="Photo"
      maxSide={640}
      onPick={onChange}
      onRemove={() => onChange(item?.photoKey ? null : undefined)}
      src={value === undefined ? saved : value?.dataUrl}
      type="image/jpeg"
    />
  )
}
