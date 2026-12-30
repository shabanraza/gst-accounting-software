import { createFileRoute } from '@tanstack/react-router'

/** One party. The page itself is drawn by the parties route around it. */
export const Route = createFileRoute('/app/masters/parties/$partyId')({
  component: () => null,
})
