import type { Metadata } from "next";
import Link from "next/link";
import { CalendarPlus } from "lucide-react";

import { NewAppointmentButton } from "@/components/appointments/appointment-desk";
import { AppointmentList } from "@/components/appointments/appointment-list";
import { RequestList } from "@/components/dashboard/request-list";
import { SetupChecklist } from "@/components/dashboard/setup-checklist";
import { TeamToday } from "@/components/dashboard/team-today";
import { BookingLink } from "@/components/settings/booking-link";
import { EmptyState } from "@/components/shared/empty-state";
import { Figures } from "@/components/shared/figures";
import { KeepFresh } from "@/components/shared/keep-fresh";
import { PageHeader } from "@/components/shared/page-header";
import { getToday } from "@/features/analytics/queries";
import { getBookingOptions } from "@/features/appointments/options";
import { bookingPath } from "@/features/booking/paths";
import { getSalonSchedule } from "@/features/scheduling/queries";
import { getBusinessSettings, getNow } from "@/features/settings/queries";
import { setupSteps } from "@/features/settings/setup";
import { formatDay, formatMoney } from "@/lib/format";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const now = await getNow();
  const [today, settings, options, { hours }] = await Promise.all([
    getToday(),
    getBusinessSettings(),
    getBookingOptions(),
    getSalonSchedule(now, now),
  ]);
  const { summary, closed } = today;
  const listed = today.appointments.filter(({ status }) => status !== "cancelled");
  const date = formatDay(today.date, "long");

  return (
    <div className="flex flex-col gap-6">
      <KeepFresh />
      <PageHeader
        title="Today"
        description={
          closed ? `${date}. Closed${closed.reason ? ` for ${closed.reason}` : ""}.` : date
        }
      >
        <NewAppointmentButton />
      </PageHeader>

      <SetupChecklist steps={setupSteps({ settings, hours, ...options })} />
      {today.requests.length > 0 && <RequestList requests={today.requests} />}

      <Figures
        items={[
          { label: "Appointments", value: summary.appointments },
          { label: "Still to come", value: summary.toCome },
          { label: "Taken so far", value: formatMoney(summary.revenue) },
          { label: "Still booked", value: formatMoney(summary.stillBooked) },
          { label: "New customers", value: today.newCustomers, note: "In the last 7 days" },
        ]}
      />

      <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
        <section aria-labelledby="schedule" className="flex min-w-0 flex-col gap-2">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="schedule" className="font-medium">
              Schedule
            </h2>
            <Link
              href="/calendar"
              className="rounded-sm text-sm underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              Open the calendar
            </Link>
          </div>
          {listed.length > 0 ? (
            <AppointmentList appointments={listed} />
          ) : (
            <EmptyState
              icon={CalendarPlus}
              title="Nothing booked today"
              description="Walk-ins and phone bookings can be added as they come."
            />
          )}
        </section>

        <div className="flex flex-col gap-6">
          <TeamToday team={today.team} closed={closed !== null} />
          {settings.onlineBookingEnabled && settings.slug && (
            <section aria-labelledby="booking-page" className="flex flex-col gap-2">
              <h2 id="booking-page" className="font-medium">
                Your booking page
              </h2>
              <BookingLink path={bookingPath(settings.slug)} />
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
