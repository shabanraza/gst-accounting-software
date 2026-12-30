import * as React from 'react'
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { DownloadIcon, PlusIcon, UploadIcon, UsersIcon } from 'lucide-react'

import { ListMessage } from '#/components/list-page/data-list.tsx'
import {
  MasterDetail,
  MasterList,
} from '#/components/list-page/master-detail.tsx'
import { RowMenu } from '#/components/list-page/row-menu.tsx'
import { SummaryStrip } from '#/components/list-page/summary-strip.tsx'
import { Button } from '#/components/ui/button.tsx'
import { SearchInput } from '#/components/ui/search-input.tsx'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select.tsx'
import { WorkspacePage } from '#/features/app-shell/components/workspace-page.tsx'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { partiesToCsv } from '#/features/exports/masters-export.ts'
import { usePartiesList } from '#/features/masters/use-master-data.ts'
import { CreatePartyDialog } from '#/features/parties/components/create-party-dialog.tsx'
import {
  PartyDetail,
  balanceView,
} from '#/features/parties/components/party-detail.tsx'
import { selectParties } from '#/features/parties/party-list.ts'
import { listPartyGroups } from '#/features/parties/party-form-checks.ts'
import { useDebouncedValue } from '#/hooks/use-debounced-value.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { localCalendarDate } from '#/lib/calendar-date.ts'
import { downloadCsvFile } from '#/lib/csv.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { cn } from '#/lib/utils.ts'

import type { PartyFilter, PartySort } from '#/features/parties/party-list.ts'
import type { PartyRecord } from '#/features/parties/party-service.ts'

const filterOptions: Array<{ value: PartyFilter; label: string }> = [
  { value: 'all', label: 'All parties' },
  { value: 'customer', label: 'Customers' },
  { value: 'supplier', label: 'Suppliers' },
  { value: 'get', label: "You'll get" },
  { value: 'give', label: "You'll give" },
]

const sortOptions: Array<{ value: PartySort; label: string }> = [
  { value: 'name', label: 'Name' },
  { value: 'balance', label: 'Highest balance' },
  { value: 'newest', label: 'Newest first' },
]

export function PartiesPanel({
  partyId,
  createOpen,
  onCreateOpenChange,
}: {
  partyId?: string
  createOpen: boolean
  onCreateOpenChange: (open: boolean) => void
}) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const {
    companyId,
    capabilities,
    isReady,
    error: workspaceError,
  } = useWorkspace()
  const canEdit = capabilities.includes('manage_masters')
  const [query, setQuery] = React.useState('')
  const search = useDebouncedValue(query)
  const [filter, setFilter] = React.useState<PartyFilter>('all')
  const [group, setGroup] = React.useState('')
  const [sort, setSort] = React.useState<PartySort>('name')
  const [editParty, setEditParty] = React.useState<PartyRecord | null>(null)

  const partiesQuery = usePartiesList()
  const balancesQuery = useQuery(
    trpc.parties.balances.queryOptions(
      companyId && isReady ? { companyId } : skipToken,
    ),
  )
  const balanceById = new Map(
    balancesQuery.data?.map((entry) => [entry.partyId, entry.balance]),
  )
  const balanceOf = (id: string) =>
    balancesQuery.data ? (balanceById.get(id) ?? '0.00') : undefined

  const parties = partiesQuery.data
  const groups = listPartyGroups(parties)
  const rows = selectParties(parties, balanceById, {
    search,
    filter,
    group,
    sort,
  })
  const filtered = Boolean(search.trim() || group || filter !== 'all')
  const clearFilters = () => {
    setQuery('')
    setGroup('')
    setFilter('all')
  }

  // On a computer the first party shows until one is picked.
  const selected = partyId
    ? parties.find((party) => party.id === partyId)
    : rows.at(0)

  const totals = { get: 0, give: 0 }
  for (const { balance } of balancesQuery.data ?? []) {
    const amount = Number(balance)
    if (amount > 0) totals.get += amount
    else totals.give -= amount
  }

  const newButton = canEdit ? (
    <Button onClick={() => onCreateOpenChange(true)} size="lg" type="button">
      <PlusIcon data-icon="inline-start" />
      New party
    </Button>
  ) : null

  return (
    <WorkspacePage
      actions={
        <>
          <RowMenu
            actions={[
              canEdit && {
                label: 'Import parties',
                icon: UploadIcon,
                onSelect: () => void navigate({ to: '/app/imports' }),
              },
              {
                label: 'Export to Excel (CSV)',
                icon: DownloadIcon,
                disabled: rows.length === 0,
                onSelect: () =>
                  downloadCsvFile(
                    `parties-${localCalendarDate()}.csv`,
                    partiesToCsv(rows, (id) => balanceById.get(id) ?? ''),
                  ),
              },
            ]}
            label="More actions for parties"
            size="icon-lg"
            variant="outline"
          />
          {newButton}
        </>
      }
      title="Parties"
    >
      {workspaceError ? (
        <p className="text-sm text-destructive">{workspaceError}</p>
      ) : null}
      {parties.length > 0 ? (
        <div className={cn(partyId && 'max-lg:hidden')}>
          <SummaryStrip
            figures={[
              {
                label: "You'll get",
                value: formatInr(totals.get),
                tone: 'money-in',
                selected: filter === 'get',
                onSelect: () => setFilter(filter === 'get' ? 'all' : 'get'),
              },
              {
                label: "You'll give",
                value: formatInr(totals.give),
                tone: 'money-out',
                selected: filter === 'give',
                onSelect: () => setFilter(filter === 'give' ? 'all' : 'give'),
              },
            ]}
            loading={balancesQuery.isPending}
          />
        </div>
      ) : null}
      <MasterDetail
        detail={
          selected ? (
            <PartyDetail
              balance={balanceOf(selected.id)}
              key={selected.id}
              onBack={() => void navigate({ to: '/app/masters/parties' })}
              onEdit={() => setEditParty(selected)}
              party={selected}
            />
          ) : partyId && !partiesQuery.isLoading ? (
            <div className="rounded-lg border bg-card">
              <ListMessage
                action={
                  <Button
                    onClick={() =>
                      void navigate({ to: '/app/masters/parties' })
                    }
                    type="button"
                    variant="outline"
                  >
                    All parties
                  </Button>
                }
                icon={UsersIcon}
                title="This party was not found"
              />
            </div>
          ) : null
        }
        isDetailOpen={Boolean(partyId)}
        list={
          <MasterList
            card={(party) => {
              const balance = balanceOf(party.id)
              const view = balanceView(balance)
              return {
                title: party.name,
                subtitle: party.contactPhone || party.city || party.gstin,
                amount:
                  balance === undefined ? null : (
                    <span className={view.className}>
                      {formatInr(Math.abs(Number(balance)))}
                    </span>
                  ),
                amountNote: balance === undefined ? null : view.label,
              }
            }}
            empty={{
              title: 'No parties yet',
              icon: UsersIcon,
              action: canEdit ? (
                <Button
                  onClick={() => onCreateOpenChange(true)}
                  type="button"
                  variant="outline"
                >
                  Add your first party
                </Button>
              ) : undefined,
            }}
            error={partiesQuery.isError}
            label="Parties"
            loading={partiesQuery.isLoading}
            onClearFilters={filtered ? clearFilters : undefined}
            onRetry={() =>
              void queryClient.invalidateQueries({
                queryKey: trpc.parties.pathKey(),
              })
            }
            onSelect={(party) =>
              void navigate({
                to: '/app/masters/parties/$partyId',
                params: { partyId: party.id },
              })
            }
            rowKey={(party) => party.id}
            rows={rows}
            selectedId={selected?.id}
            toolbar={
              <>
                <SearchInput
                  aria-label="Search parties"
                  data-list-search=""
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search name, phone or GSTIN"
                  type="search"
                  value={query}
                />
                <div className="flex gap-2">
                  <Select
                    onValueChange={(value) => {
                      if (value.startsWith('group:')) {
                        setGroup(value.slice(6))
                        setFilter('all')
                      } else {
                        setGroup('')
                        setFilter(value as PartyFilter)
                      }
                    }}
                    value={group ? `group:${group}` : filter}
                  >
                    <SelectTrigger aria-label="Show" className="min-w-0 flex-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {filterOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                      {groups.length > 0 ? (
                        <SelectGroup>
                          <SelectLabel>Groups</SelectLabel>
                          {groups.map((entry) => (
                            <SelectItem key={entry} value={`group:${entry}`}>
                              {entry}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      ) : null}
                    </SelectContent>
                  </Select>
                  <Select
                    onValueChange={(value) => setSort(value as PartySort)}
                    value={sort}
                  >
                    <SelectTrigger
                      aria-label="Sort by"
                      className="min-w-0 flex-1"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {sortOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>
              </>
            }
          />
        }
      />

      <CreatePartyDialog onOpenChange={onCreateOpenChange} open={createOpen} />
      <CreatePartyDialog
        onOpenChange={(open) => {
          if (!open) setEditParty(null)
        }}
        open={editParty !== null}
        party={editParty}
      />
    </WorkspacePage>
  )
}
