# IMEI tracking plan

**Goal:** track each handset by IMEI. The item is the model; a handset is one unit of it.

## Data
- `items.tracks_imei` (boolean). Only for stock items.
- `item_units`: one row per handset. `company_id`, `item_id`, `imei1`, `imei2`,
  `godown_name`, `purchase_bill_id`, `sales_invoice_id`, `status`
  (`in_stock` | `sold` | `returned`). IMEI unique per company.
- `sales_invoice_lines.imeis`, `purchase_bill_lines.imeis`: what the document
  said, so reprints stay right after a return or cancel.

## Rules
- IMEI is 15 digits with a valid Luhn check digit. IMEI 2 is optional.
- Handsets on a line equal its quantity, in the item's main unit.
- Purchase and opening stock register handsets. Sales claim `in_stock` ones.
- Cancelling a sale or returning it frees them; a purchase return marks them `returned`.
- IMEI tracking can be switched only while the item has no stock.

## Not supported yet (refused with a message)
Stock adjustment, godown transfer, GRN and recurring invoices for IMEI items.

## Tasks
1. IMEI rules and `item_units` store, migration.
2. Item flag; opening stock registers handsets.
3. Purchase bill, sale, cancel.
4. Sales and purchase returns.
5. Refusals.
6. Item dialog, bill IMEI popup, scan by IMEI, print, IMEI search.
