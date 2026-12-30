import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group.tsx'

/** Two or three choices side by side; one is always on. */
export function ChoiceToggle<T extends string>({
  label,
  value,
  options,
  onValueChange,
  disabled,
  className,
}: {
  label: string
  value: T
  options: ReadonlyArray<{ value: T; label: string }>
  onValueChange: (value: T) => void
  disabled?: boolean
  className?: string
}) {
  return (
    <ToggleGroup
      aria-label={label}
      className={className}
      disabled={disabled}
      onValueChange={(next) => {
        if (next) onValueChange(next as T)
      }}
      type="single"
      value={value}
      variant="outline"
    >
      {options.map((option) => (
        <ToggleGroupItem
          className="data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
          key={option.value}
          value={option.value}
        >
          {option.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
