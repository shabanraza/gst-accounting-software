import { createFileRoute } from '@tanstack/react-router'

/** One item. The page itself is drawn by the items route around it. */
export const Route = createFileRoute('/app/masters/items/$itemId')({
  component: () => null,
})
