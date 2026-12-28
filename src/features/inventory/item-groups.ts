import { itemGroups } from '#/features/app-shell/data/india-masters.ts'

/** The group with this name, whatever its case, or the name as typed. */
export function findItemGroup(groups: Array<string>, name: string): string {
  const typed = name.trim().replace(/\s+/g, ' ')
  return (
    groups.find((group) => group.toLowerCase() === typed.toLowerCase()) ?? typed
  )
}

/** The standard groups, then the company's own, each listed once. */
export function listItemGroups(used: Array<string>): Array<string> {
  const groups: Array<string> = [...itemGroups]
  for (const name of used) {
    const group = findItemGroup(groups, name)
    if (group && !groups.includes(group)) groups.push(group)
  }
  return groups
}
