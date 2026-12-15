import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button.tsx'
import { Label } from '#/components/ui/label.tsx'
import { InvoiceTemplateSelect } from '#/features/documents/components/invoice-template-select.tsx'
import { getFormErrorMessage } from '#/features/app-shell/form-error.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { useTRPC } from '#/integrations/trpc/react.ts'

import type { InvoiceTemplate } from '#/features/documents/invoice-template.ts'

type InvoiceTemplateControlProps = {
  value: InvoiceTemplate
  onValueChange: (value: InvoiceTemplate) => void
  /** The company default as saved today. */
  savedTemplate: InvoiceTemplate
  className?: string
}

/** Template switcher for the preview and print views; never printed. */
export function InvoiceTemplateControl({
  value,
  onValueChange,
  savedTemplate,
  className,
}: InvoiceTemplateControlProps) {
  const trpc = useTRPC()
  const { companyId, company, refresh } = useWorkspace()
  const updateProfile = useMutation(
    trpc.companies.updateProfile.mutationOptions(),
  )

  async function handleSetDefault() {
    if (!companyId || !company) return
    try {
      await updateProfile.mutateAsync({
        companyId,
        addressLine1: company.addressLine1,
        addressLine2: company.addressLine2,
        city: company.city,
        pincode: company.pincode,
        pan: company.pan,
        contactPhone: company.contactPhone,
        contactEmail: company.contactEmail,
        bankName: company.bankName,
        bankAccountNumber: company.bankAccountNumber,
        bankIfsc: company.bankIfsc,
        authorizedSignatory: company.authorizedSignatory,
        logoUrl: company.logoUrl,
        invoiceTerms: company.invoiceTerms,
        upiId: company.upiId,
        invoiceTemplate: value,
      })
      await refresh()
      toast.success('Default invoice template saved')
    } catch (err) {
      toast.error(getFormErrorMessage(err, 'Unable to save template'))
    }
  }

  return (
    <div
      className={`flex flex-wrap items-center gap-2 print:hidden ${className ?? ''}`}
    >
      <Label className="text-sm" htmlFor="invoice-template">
        Template
      </Label>
      <InvoiceTemplateSelect
        className="w-40"
        id="invoice-template"
        onValueChange={onValueChange}
        size="sm"
        value={value}
      />
      {companyId && value !== savedTemplate ? (
        <Button
          disabled={updateProfile.isPending}
          onClick={() => void handleSetDefault()}
          size="sm"
          type="button"
          variant="outline"
        >
          {updateProfile.isPending ? 'Saving…' : 'Set as default'}
        </Button>
      ) : null}
    </div>
  )
}
