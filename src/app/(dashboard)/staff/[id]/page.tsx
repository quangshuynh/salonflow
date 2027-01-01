import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { SettingsSection } from "@/components/settings/settings-section";
import { BackLink } from "@/components/shared/back-link";
import { ScheduleForm } from "@/components/staff/schedule-form";
import { StaffActions } from "@/components/staff/staff-actions";
import { TimeOffList } from "@/components/staff/time-off";
import { getSalonSchedule } from "@/features/scheduling/queries";
import { groupServicesByCategory } from "@/features/services/helpers";
import { getServices } from "@/features/services/queries";
import { getBusinessSettings, getNow } from "@/features/settings/queries";
import { STAFF_ROLE_LABELS } from "@/features/staff/constants";
import { getStaff, getStaffServices } from "@/features/staff/queries";
import { addDays, todayIn, zonedToInstant } from "@/lib/time";
import { PLANNING_DAYS } from "@/lib/validations/schedule";

type Params = { params: Promise<{ id: string }> };

async function findMember(id: string) {
  return (await getStaff()).find((member) => member.id === id);
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const member = await findMember((await params).id);
  return { title: member?.name ?? "Not found" };
}

export default async function StaffMemberPage({ params }: Params) {
  const member = await findMember((await params).id);
  if (!member) notFound();

  const [services, performs, { timeZone }, now] = await Promise.all([
    getServices(),
    getStaffServices(),
    getBusinessSettings(),
    getNow(),
  ]);
  const today = todayIn(timeZone, now);
  // From this morning, so that an hour off which is just over still shows.
  const { team } = await getSalonSchedule(
    zonedToInstant(today, 0, timeZone),
    zonedToInstant(addDays(today, PLANNING_DAYS + 1), 0, timeZone)
  );
  const schedule = team.find(({ staffId }) => staffId === member.id);
  const menu = services.filter(({ isActive }) => isActive);
  const own = performs[member.id] ?? [];
  const groups = groupServicesByCategory(menu.filter(({ id }) => own.includes(id)));

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <BackLink href="/staff">All staff</BackLink>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{member.name}</h1>
            <p className="text-sm text-muted-foreground">
              {STAFF_ROLE_LABELS[member.role]}
              {!member.isActive && ", no longer working here"}
              {member.isActive && !member.onlineBooking && ", not bookable online"}
            </p>
          </div>
          <div className="flex gap-2">
            <StaffActions member={member} performs={own} services={menu} />
          </div>
        </div>
      </div>

      <SettingsSection
        id="hours"
        title="Hours"
        description="When they work each week, and when they stop for a break."
      >
        <ScheduleForm
          key={member.id}
          member={member}
          schedule={schedule ?? { hours: [], breaks: [] }}
        />
      </SettingsSection>

      <SettingsSection
        id="time-off"
        title="Time off"
        description="Holidays, appointments of their own, or any time they can't be booked."
      >
        <TimeOffList member={member} timeOff={schedule?.timeOff ?? []} today={today} />
      </SettingsSection>

      <SettingsSection
        id="services"
        title="Services"
        description="What they can be booked for. Change it with Edit, or from the service itself."
      >
        {groups.length > 0 ? (
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            {groups.map(({ category, label, services: performed }) => (
              <div key={category}>
                <dt className="font-medium">{label}</dt>
                <dd className="text-muted-foreground">
                  {performed.map(({ name }) => name).join(", ")}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">
            None yet, so customers can&apos;t book them.{" "}
            {menu.length === 0 && (
              <Link href="/services" className="text-foreground underline underline-offset-4">
                Add services to your menu
              </Link>
            )}
          </p>
        )}
      </SettingsSection>
    </div>
  );
}
