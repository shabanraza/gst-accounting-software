import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog.tsx'
import { Kbd, KbdGroup } from '#/components/ui/kbd.tsx'

type Shortcut = { keys: Array<string>; action: string }

const SECTIONS: Array<{ title: string; shortcuts: Array<Shortcut> }> = [
  {
    title: 'Anywhere',
    shortcuts: [
      { keys: ['Alt', 'S'], action: 'New sale' },
      { keys: ['Alt', 'P'], action: 'New purchase' },
      { keys: ['Alt', 'R'], action: 'Payment in' },
      { keys: ['Alt', 'Y'], action: 'Payment out' },
      { keys: ['Alt', 'A'], action: 'Ask AI' },
      { keys: ['Ctrl', 'K'], action: 'Search pages, parties and items' },
      { keys: ['Ctrl', 'B'], action: 'Show or hide the menu' },
      { keys: ['?'], action: 'This list' },
    ],
  },
  {
    title: 'In a list',
    shortcuts: [
      { keys: ['/'], action: 'Search the list' },
      { keys: ['Enter'], action: 'Open the row' },
    ],
  },
  {
    title: 'In a bill',
    shortcuts: [
      { keys: ['F2'], action: 'Save' },
      { keys: ['Shift', 'F2'], action: 'Save and start a new one' },
      { keys: ['Ctrl', 'Enter'], action: 'Save, from any field' },
      { keys: ['Enter'], action: 'Next field; after discount, a new row' },
      { keys: ['F9'], action: 'Remove the item row' },
    ],
  },
]

export function KeyboardShortcutsDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
        </DialogHeader>
        <div className="flex max-h-[70dvh] flex-col gap-4 overflow-y-auto">
          {SECTIONS.map(({ title, shortcuts }) => (
            <section className="flex flex-col gap-1" key={title}>
              <h3 className="text-xs font-medium text-muted-foreground">
                {title}
              </h3>
              <ul className="flex flex-col divide-y">
                {shortcuts.map((shortcut) => (
                  <li
                    className="flex items-center justify-between gap-4 py-1.5"
                    key={shortcut.action}
                  >
                    <span>{shortcut.action}</span>
                    <KbdGroup className="shrink-0">
                      {shortcut.keys.map((key) => (
                        <Kbd key={key}>{key}</Kbd>
                      ))}
                    </KbdGroup>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
