import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, UserCog } from "lucide-react";

import { describeDay } from "@/components/calendar/describe-day";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { NewStaffButton } from "@/components/staff/staff-dialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { getCalendar } from "@/features/appointments/queries";
import { getServices } from "@/features/services/queries";
import { STAFF_ROLE_LABELS } from "@/features/staff/constants";
import { getStaff, getStaffServices } from "@/features/staff/queries";
import { countOf, formatClockRange } from "@/lib/format";
import type { StaffMember } from "@/types";

export const metadata: Metadata = { title: "Staff" };

export default async function StaffPage() {
  const [staff, services, performs, { days }] = await Promise.all([
    getStaff(),
    getServices(),
    getStaffServices(),
    getCalendar({ date: null, view: "day", staffId: null }),
  ]);
  const [{ columns, closed }] = days;
  const menu = services.filter(({ isActive }) => isActive);
  const offered = new Set(menu.map(({ id }) => id));
  const working = staff.filter(({ isActive }) => isActive);
  const left = staff.filter(({ isActive }) => !isActive);

  function today(id: string): string {
    const column = columns.find(({ member }) => member.id === id);
    if (closed || !column) return "Closed today";
    const { hours, workingMin } = column;
    if (hours.length === 0 || workingMin <= 0) return describeDay(column, false);
    const span = formatClockRange(hours[0].startsMin, hours[hours.length - 1].endsMin);
    return `${span}, ${describeDay(column, false).toLowerCase()}`;
  }

  const describe = ({ id, onlineBooking }: StaffMember) => {
    const count = (performs[id] ?? []).filter((service) => offered.has(service)).length;
    if (count === 0) return "Performs no services yet, so customers can't book them";
    return `${countOf(count, "service")}${onlineBooking ? "" : ", not bookable online"}`;
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Staff" description={countOf(working.length, "team member")}>
        <NewStaffButton services={menu} />
      </PageHeader>

      {staff.length === 0 ? (
        <EmptyState
          icon={UserCog}
          title="Nobody on the team yet"
          description="Add yourself and anyone else who takes appointments."
        >
          <NewStaffButton services={menu} className="mt-2" />
        </EmptyState>
      ) : (
        <>
          <ul className="divide-y rounded-xl border">
            {working.map((member) => (
              <PersonRow key={member.id} member={member} detail={describe(member)}>
                {today(member.id)}
              </PersonRow>
            ))}
          </ul>
          {left.length > 0 && (
            <section aria-labelledby="left" className="flex flex-col gap-2">
              <h2 id="left" className="font-medium">
                No longer working here
              </h2>
              <ul className="divide-y rounded-xl border">
                {left.map((member) => (
                  <PersonRow key={member.id} member={member} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function PersonRow({
  member,
  detail,
  children,
}: {
  member: StaffMember;
  detail?: string;
  children?: React.ReactNode;
}) {
  return (
    <li className="relative flex items-center gap-3 px-4 py-3 text-sm focus-within:bg-muted/50 hover:bg-muted/50">
      <Avatar className="size-9">
        <AvatarFallback aria-hidden>{member.initials}</AvatarFallback>
      </Avatar>
      <div className="grid min-w-0 flex-1 gap-x-4 sm:grid-cols-[1fr_auto] sm:items-center">
        <div className="min-w-0">
          <Link
            href={`/staff/${member.id}`}
            className="font-medium outline-none after:absolute after:inset-0 after:content-[''] focus-visible:after:rounded-xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
          >
            {member.name}
          </Link>
          <span className="text-muted-foreground">, {STAFF_ROLE_LABELS[member.role]}</span>
          {detail && <p className="text-muted-foreground">{detail}</p>}
        </div>
        {children && <p className="tabular-nums sm:text-right">{children}</p>}
      </div>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </li>
  );
}
