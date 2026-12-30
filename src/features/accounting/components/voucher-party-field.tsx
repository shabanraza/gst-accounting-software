import { FormField } from '#/components/form-field.tsx'
import { Button } from '#/components/ui/button.tsx'
import { Input } from '#/components/ui/input.tsx'
import { Textarea } from '#/components/ui/textarea.tsx'
import { toPrintParty } from '#/features/documents/voucher-print-mappers.ts'
import type { BillPartyDetails } from '#/features/gst/tax-invoice-compliance.ts'
import { MasterLookup } from '#/features/app-shell/components/master-lookup.tsx'
import { stateLabel } from '#/features/app-shell/data/india-masters.ts'
import {
  RecentPartyChips,
  SupplyRegionBadge,
} from '#/features/parties/components/recent-party-chips.tsx'
import type { SupplyRegion } from '#/features/accounting/voucher-math.ts'
import type { PartyRecord } from '#/features/parties/party-service.ts'

/** Who the bill is for, with their GSTIN and state once chosen. */
export function VoucherPartyField({
  isSales,
  parties,
  party,
  value,
  recentIds,
  error,
  placeOfSupply,
  region,
  showsGst,
  onEditDetails,
  onSelect,
  onPicked,
  onCreate,
}: {
  isSales: boolean
  parties: Array<PartyRecord>
  party: PartyRecord | undefined
  value: string
  recentIds: Array<string>
  error: string | undefined
  placeOfSupply: string
  region: SupplyRegion
  showsGst: boolean
  /** Opens the phone and addresses for this bill, unless already open. */
  onEditDetails: (() => void) | undefined
  onSelect: (partyId: string) => void
  onPicked: () => void
  onCreate: () => void
}) {
  const kind = isSales ? 'customer' : 'supplier'
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <FormField
        error={error}
        label={isSales ? 'Customer' : 'Supplier'}
        required
      >
        {(control) => (
          <MasterLookup
            {...control}
            cellId="party"
            createAction={{ label: `Add new ${kind}…`, onSelect: onCreate }}
            emptyText="No matches."
            onPicked={onPicked}
            onValueChange={onSelect}
            options={parties.map((entry) => ({
              value: entry.id,
              label: entry.name,
              keywords: `${entry.gstin ?? ''} ${entry.contactPhone ?? ''} ${entry.stateCode}`,
              description: `${entry.gstin ?? 'Unregistered'} · ${stateLabel(entry.stateCode)}`,
            }))}
            placeholder={`Select ${kind}`}
            searchPlaceholder="Search name, phone or GSTIN"
            title={`Select ${kind}`}
            value={value}
          />
        )}
      </FormField>
      {party ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className="break-all">{party.gstin ?? 'Unregistered'}</span>
          <span>{stateLabel(placeOfSupply)}</span>
          {showsGst ? <SupplyRegionBadge region={region} /> : null}
          {onEditDetails ? (
            <Button
              className="h-auto px-0"
              onClick={onEditDetails}
              size="xs"
              type="button"
              variant="link"
            >
              Phone & addresses
            </Button>
          ) : null}
        </div>
      ) : (
        <RecentPartyChips
          createLabel={`Add new ${kind}…`}
          onCreateNew={onCreate}
          onSelect={(id) => {
            onSelect(id)
            requestAnimationFrame(onPicked)
          }}
          parties={parties}
          recentIds={recentIds}
          selectedId={value}
        />
      )}
    </div>
  )
}

/** The customer's phone and addresses as this bill gives them. */
export function BillPartyDetailsFields({
  party,
  details,
  onChange,
}: {
  party: PartyRecord
  details: BillPartyDetails
  onChange: (details: BillPartyDetails) => void
}) {
  const saved = toPrintParty(party)
  return (
    <div className="grid gap-4 border-t pt-4 sm:grid-cols-3">
      <FormField label="Billing address">
        {(control) => (
          <Textarea
            {...control}
            maxLength={500}
            onChange={(event) =>
              onChange({ ...details, billingAddress: event.target.value })
            }
            rows={2}
            value={details.billingAddress ?? saved.billingAddress ?? ''}
          />
        )}
      </FormField>
      <FormField label="Deliver to">
        {(control) => (
          <Textarea
            {...control}
            maxLength={500}
            onChange={(event) =>
              onChange({ ...details, shippingAddress: event.target.value })
            }
            rows={2}
            value={details.shippingAddress ?? saved.shippingAddress ?? ''}
          />
        )}
      </FormField>
      <FormField label="Phone">
        {(control) => (
          <Input
            {...control}
            inputMode="tel"
            maxLength={40}
            onChange={(event) =>
              onChange({ ...details, partyPhone: event.target.value })
            }
            value={details.partyPhone ?? saved.contactPhone ?? ''}
          />
        )}
      </FormField>
    </div>
  )
}
