/**
 * Prints one paper by itself, from a sheet or any other screen. The paper is
 * copied to the page body for the print, so nothing around it is printed or
 * cuts it off; styles.css hides everything else meanwhile.
 */
export function printPaper(id = 'voucher-print-root') {
  const paper = document.getElementById(id)
  if (!paper) {
    window.print()
    return
  }
  const holder = document.createElement('div')
  holder.setAttribute('data-print-paper', '')
  holder.append(paper.cloneNode(true))
  document.body.append(holder)
  window.addEventListener('afterprint', () => holder.remove(), { once: true })
  window.print()
}
