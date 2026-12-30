import { createFileRoute } from '@tanstack/react-router'

import { BulkItemsPage } from '#/features/inventory/components/bulk-items-page.tsx'

export const Route = createFileRoute('/app/masters/items-bulk')({
  component: BulkItemsPage,
})
