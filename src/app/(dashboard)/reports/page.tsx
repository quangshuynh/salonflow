import type { Metadata } from "next";
import Link from "next/link";
import { ChartColumn } from "lucide-react";

import { TakingsChart } from "@/components/reports/takings-chart";
import { EmptyState } from "@/components/shared/empty-state";
import { Figures } from "@/components/shared/figures";
import { FilterArea, FilterResults, FilterTabs } from "@/components/shared/filters";
import { PageHeader } from "@/components/shared/page-header";
import { ShareBar } from "@/components/shared/share-bar";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getReport } from "@/features/analytics/queries";
import {
  chartBars,
  describeChange,
  REPORT_PERIODS,
  type ReportDays,
  type ServicePerformance,
  type StaffPerformance,
} from "@/features/analytics/reports";
import { countOf, formatDays, formatMoney } from "@/lib/format";
import { oneOf, type SearchParams } from "@/lib/search-params";

export const metadata: Metadata = { title: "Reports" };

const LABELS: Record<ReportDays, string> = { 7: "7 days", 28: "4 weeks", 91: "13 weeks" };
const OPENS_WITH: ReportDays = 28;

/** Compared as shown, so "$61, down from $61" can't happen. */
const wholeDollars = (amount: number | null | undefined) =>
  amount === null || amount === undefined ? null : Math.round(amount);

const percent = (share: number) => `${Math.round(share * 100)}%`;

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const chosen = oneOf(params.days, REPORT_PERIODS.map(String), String(OPENS_WITH));
  const report = await getReport(Number(chosen) as ReportDays);
  const { totals, previous, unmarked } = report;
  const missed = totals.cancelled + totals.noShows;
  const ticket = wholeDollars(totals.averageTicket);

  return (
    <FilterArea params={params}>
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Reports"
          description={`${formatDays(report.from, report.to)}${
            previous ? `, compared with ${formatDays(report.previousFrom, report.previousTo)}` : ""
          }`}
        >
          <FilterTabs
            name="days"
            label="Period"
            value={chosen}
            initial={String(OPENS_WITH)}
            options={REPORT_PERIODS.map((days) => ({ value: String(days), label: LABELS[days] }))}
          />
        </PageHeader>

        <FilterResults className="flex flex-col gap-8">
          {unmarked > 0 && (
            <p className="-mb-4 rounded-xl border border-amber-600/40 bg-amber-50 px-4 py-3 text-sm text-pretty text-amber-950 dark:border-amber-300/25 dark:bg-amber-950/25 dark:text-amber-100">
              {countOf(unmarked, "earlier visit")} in this period{" "}
              {unmarked === 1 ? "isn't" : "aren't"} marked as completed or a no-show yet, so{" "}
              {unmarked === 1 ? "it isn't" : "they aren't"} counted here.{" "}
              <Link
                href="/appointments?when=past&status=open"
                className="font-medium underline underline-offset-4 outline-none focus-visible:rounded-sm focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {unmarked === 1 ? "Mark it" : "Mark them"}
              </Link>
            </p>
          )}
          <Figures
            items={[
              {
                label: "Takings",
                value: formatMoney(totals.revenue),
                note: describeChange(totals.revenue, previous?.revenue, formatMoney),
              },
              {
                label: "Visits",
                value: totals.completed,
                note: describeChange(totals.completed, previous?.completed, String),
              },
              {
                label: "Average visit",
                value: ticket === null ? "None yet" : formatMoney(ticket),
                note: describeChange(ticket, wholeDollars(previous?.averageTicket), formatMoney),
              },
              {
                label: "Booked online",
                value: totals.completed > 0 ? percent(totals.online / totals.completed) : "None yet",
                note: "Of completed visits",
              },
              {
                label: "Cancelled or missed",
                value: missed,
                note: `${totals.cancelled} cancelled, ${countOf(totals.noShows, "no-show")}`,
              },
            ]}
          />

          {totals.completed === 0 ? (
            <EmptyState
              icon={ChartColumn}
              title="Nothing completed in this period"
              description="Mark visits as completed from the calendar, and what they brought in shows up here."
            />
          ) : (
            <>
              <section aria-labelledby="takings" className="flex flex-col gap-3">
                <h2 id="takings" className="font-medium">
                  Takings by {report.daily.length > 31 ? "week" : "day"}
                </h2>
                <TakingsChart bars={chartBars(report.daily)} />
              </section>
              <div className="grid items-start gap-8 xl:grid-cols-2 xl:gap-6">
                <Services services={report.services} />
                <Staff staff={report.staff} />
              </div>
            </>
          )}
        </FilterResults>
      </div>
    </FilterArea>
  );
}

function Services({ services }: { services: ServicePerformance[] }) {
  const most = Math.max(...services.map(({ revenue }) => revenue), 1);
  return (
    <section aria-labelledby="services" className="flex min-w-0 flex-col gap-2">
      <h2 id="services" className="font-medium">
        Services
      </h2>
      <div className="overflow-hidden rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-full pl-4">Service</TableHead>
              <TableHead className="text-right">Visits</TableHead>
              <TableHead className="pr-4 text-right">Takings</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {services.map(({ id, name, bookings, revenue }) => (
              <TableRow key={id}>
                <TableCell className="max-w-0 pl-4 whitespace-normal">
                  <span className="mb-1 block font-medium">{name}</span>
                  <ShareBar share={revenue / most} />
                </TableCell>
                <TableCell className="text-right tabular-nums">{bookings}</TableCell>
                <TableCell className="pr-4 text-right font-medium tabular-nums">
                  {formatMoney(revenue)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

function Staff({ staff }: { staff: StaffPerformance[] }) {
  return (
    <section aria-labelledby="staff" className="flex min-w-0 flex-col gap-2">
      <h2 id="staff" className="font-medium">
        Staff
      </h2>
      <div className="overflow-hidden rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-full pl-4">Person</TableHead>
              <TableHead className="text-right whitespace-normal">
                <span title="Share of their working hours that was booked">Hours booked</span>
              </TableHead>
              <TableHead className="text-right">Visits</TableHead>
              <TableHead className="pr-4 text-right">Takings</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {staff.map(({ member, bookings, revenue, bookedMin, workingMin }) => (
              <TableRow key={member.id}>
                <TableCell className="max-w-0 pl-4 whitespace-normal">
                  <span className="mb-1 block font-medium">{member.name}</span>
                  {workingMin > 0 && <ShareBar share={bookedMin / workingMin} />}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {workingMin > 0
                    ? percent(bookedMin / workingMin)
                    : member.isActive
                      ? "Off"
                      : "Left"}
                </TableCell>
                <TableCell className="text-right tabular-nums">{bookings}</TableCell>
                <TableCell className="pr-4 text-right font-medium tabular-nums">
                  {formatMoney(revenue)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
