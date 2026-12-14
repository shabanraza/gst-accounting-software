import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#/components/ui/card.tsx'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table.tsx'
import { formatInr } from '#/lib/format-inr.ts'

import type { Gstr3bReport } from '#/features/gst/gstr3b-report-service.ts'

/** GSTR-3B tables 3.1 and 4 as the GST portal lays them out. */
export function Gstr3bSections({
  report,
}: {
  report: Gstr3bReport | undefined
}) {
  const outward = report?.outwardTaxableSupplies
  const itc = report?.eligibleItc
  const inwardRcm = report?.inwardReverseCharge
  const rcmItc = report?.reverseChargeItc

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            3.1 Outward supplies and inward supplies liable to reverse charge
          </CardTitle>
          <CardDescription>Net of credit and debit notes</CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nature of supplies</TableHead>
                <TableHead className="text-right">Taxable value</TableHead>
                <TableHead className="text-right">IGST</TableHead>
                <TableHead className="text-right">CGST</TableHead>
                <TableHead className="text-right">SGST/UTGST</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell className="min-w-40 whitespace-normal">
                  (a) Outward taxable supplies (other than zero rated, nil rated
                  and exempted)
                </TableCell>
                <TableCell className="text-right">{formatInr(outward?.taxableValue ?? 0)}</TableCell>
                <TableCell className="text-right">{formatInr(outward?.igst ?? 0)}</TableCell>
                <TableCell className="text-right">{formatInr(outward?.cgst ?? 0)}</TableCell>
                <TableCell className="text-right">{formatInr(outward?.sgst ?? 0)}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell className="min-w-40 whitespace-normal">
                  (b) Outward taxable supplies (zero rated)
                </TableCell>
                <TableCell className="text-right">
                  {formatInr(report?.zeroRatedSupplies.taxableValue ?? 0)}
                </TableCell>
                <TableCell className="text-right">
                  {formatInr(report?.zeroRatedSupplies.igst ?? 0)}
                </TableCell>
                <TableCell />
                <TableCell />
              </TableRow>
              <TableRow>
                <TableCell className="min-w-40 whitespace-normal">
                  (c) Other outward supplies (nil rated, exempted)
                </TableCell>
                <TableCell className="text-right">
                  {formatInr(report?.nilRatedExemptValue ?? 0)}
                </TableCell>
                <TableCell />
                <TableCell />
                <TableCell />
              </TableRow>
              <TableRow>
                <TableCell className="min-w-40 whitespace-normal">
                  (d) Inward supplies (liable to reverse charge)
                </TableCell>
                <TableCell className="text-right">{formatInr(inwardRcm?.taxableValue ?? 0)}</TableCell>
                <TableCell className="text-right">{formatInr(inwardRcm?.igst ?? 0)}</TableCell>
                <TableCell className="text-right">{formatInr(inwardRcm?.cgst ?? 0)}</TableCell>
                <TableCell className="text-right">{formatInr(inwardRcm?.sgst ?? 0)}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">4 Eligible ITC</CardTitle>
          <CardDescription>
            From purchase bills, net of debit notes
          </CardDescription>
        </CardHeader>
        <CardContent className="px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Details</TableHead>
                <TableHead className="text-right">IGST</TableHead>
                <TableHead className="text-right">CGST</TableHead>
                <TableHead className="text-right">SGST/UTGST</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell className="min-w-40 whitespace-normal">
                  (A)(3) Inward supplies liable to reverse charge
                </TableCell>
                <TableCell className="text-right">{formatInr(rcmItc?.igst ?? 0)}</TableCell>
                <TableCell className="text-right">{formatInr(rcmItc?.cgst ?? 0)}</TableCell>
                <TableCell className="text-right">{formatInr(rcmItc?.sgst ?? 0)}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>(A)(5) All other ITC</TableCell>
                <TableCell className="text-right">{formatInr(itc?.igst ?? 0)}</TableCell>
                <TableCell className="text-right">{formatInr(itc?.cgst ?? 0)}</TableCell>
                <TableCell className="text-right">{formatInr(itc?.sgst ?? 0)}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  )
}
