import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select.tsx'
import {
  INVOICE_TEMPLATES,
  INVOICE_TEMPLATE_LABELS,
  parseInvoiceTemplate,
} from '#/features/documents/invoice-template.ts'

import type { InvoiceTemplate } from '#/features/documents/invoice-template.ts'

type InvoiceTemplateSelectProps = {
  value: InvoiceTemplate
  onValueChange: (value: InvoiceTemplate) => void
  id?: string
  className?: string
  size?: 'sm' | 'default'
}

export function InvoiceTemplateSelect({
  value,
  onValueChange,
  id,
  className,
  size,
}: InvoiceTemplateSelectProps) {
  return (
    <Select
      onValueChange={(next) => onValueChange(parseInvoiceTemplate(next))}
      value={value}
    >
      <SelectTrigger className={className} id={id} size={size}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {INVOICE_TEMPLATES.map((template) => (
            <SelectItem key={template} value={template}>
              {INVOICE_TEMPLATE_LABELS[template]}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}
