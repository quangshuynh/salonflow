import { describeDay } from "@/components/calendar/describe-day";
import type { DayColumn } from "@/features/appointments/calendar";
import { countOf } from "@/lib/format";

/** Who is in, and how much of their day is still open. */
export function TeamToday({ team, closed }: { team: DayColumn[]; closed: boolean }) {
  if (team.length === 0) return null;
  return (
    <section aria-labelledby="team-today" className="flex flex-col gap-2">
      <h2 id="team-today" className="font-medium">
        Team
      </h2>
      <ul className="divide-y rounded-xl border">
        {team.map((column) => {
          const { member, placed, bookedMin, workingMin } = column;
          const share = workingMin > 0 ? Math.min(1, bookedMin / workingMin) : 0;
          return (
            <li key={member.id} className="flex flex-col gap-1.5 px-4 py-3 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate font-medium">{member.name}</span>
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {describeDay(column, closed)}
                </span>
              </div>
              {workingMin > 0 && !closed && (
                <div className="flex items-center gap-3">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <div className="h-full bg-primary" style={{ width: `${share * 100}%` }} />
                  </div>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {countOf(placed.length, "appointment")}
                  </span>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
