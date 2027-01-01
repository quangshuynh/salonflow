"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ChartBar } from "@/features/analytics/reports";
import { countOf, formatDay, formatDays, formatMoney } from "@/lib/format";

const CONFIG = {
  // The one emerald step that stands out on both a white and a dark page.
  revenue: { label: "Takings", color: "var(--chart-3)" },
} satisfies ChartConfig;

/** "Mon, Jun 15" for a day, "June 15 – 21, 2026" for a week. */
const nameOf = ({ from, to }: ChartBar) => (from === to ? formatDay(from) : formatDays(from, to));

/** "Jun 15" */
const tick = (date: string) => formatDay(date).split(", ")[1];

/** What each day, or each week of a longer report, brought in. */
export function TakingsChart({ bars }: { bars: ChartBar[] }) {
  const weekly = bars.some(({ from, to }) => from !== to);
  return (
    <div className="flex flex-col gap-3">
      <ChartContainer
        config={CONFIG}
        className="aspect-auto h-64 w-full"
        // Drawn once before it is measured; any wider and a small phone's page
        // would jump sideways for that moment.
        initialDimension={{ width: 240, height: 256 }}
        role="group"
        aria-label={`Takings by ${weekly ? "week" : "day"}. The same numbers are in the table below.`}
      >
        <BarChart data={bars} margin={{ left: 0, right: 0, top: 8 }} barCategoryGap="20%">
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="from"
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            minTickGap={24}
            tickFormatter={tick}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={52}
            tickFormatter={(value: number) => formatMoney(value)}
          />
          <ChartTooltip
            isAnimationActive={false}
            content={({ active, payload }) => {
              const bar = active ? (payload?.[0]?.payload as ChartBar | undefined) : undefined;
              if (!bar) return null;
              return (
                <div className="rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
                  <p className="text-sm font-semibold">{formatMoney(bar.revenue)}</p>
                  <p>{countOf(bar.appointments, "visit")}</p>
                  <p className="text-muted-foreground">{nameOf(bar)}</p>
                </div>
              );
            }}
          />
          <Bar
            dataKey="revenue"
            fill="var(--color-revenue)"
            activeBar={{ fillOpacity: 0.8 }}
            radius={[4, 4, 0, 0]}
            maxBarSize={24}
            isAnimationActive={false}
          />
        </BarChart>
      </ChartContainer>
      <details className="text-sm">
        <summary className="w-fit cursor-pointer rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
          Show as a table
        </summary>
        <div
          role="region"
          aria-label={`Takings by ${weekly ? "week" : "day"}, as a table`}
          // So that the arrow keys can scroll it: nothing in it takes focus.
          tabIndex={0}
          className="mt-2 max-h-72 overflow-y-auto rounded-xl border outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">{weekly ? "Week" : "Day"}</TableHead>
                <TableHead className="text-right">Visits</TableHead>
                <TableHead className="pr-4 text-right">Takings</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {bars.map((bar) => (
                <TableRow key={bar.from}>
                  <TableCell className="pl-4">{nameOf(bar)}</TableCell>
                  <TableCell className="text-right tabular-nums">{bar.appointments}</TableCell>
                  <TableCell className="pr-4 text-right tabular-nums">
                    {formatMoney(bar.revenue)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </details>
    </div>
  );
}
