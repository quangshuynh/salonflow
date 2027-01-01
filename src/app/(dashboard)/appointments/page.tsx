import type { Metadata } from "next";
import { CalendarPlus, History, SearchX } from "lucide-react";

import { NewAppointmentButton } from "@/components/appointments/appointment-desk";
import { AppointmentsByDay } from "@/components/appointments/appointment-list";
import { EmptyState } from "@/components/shared/empty-state";
import {
  FilterArea,
  FilterResults,
  FilterSearch,
  FilterSelect,
  FilterTabs,
  Pagination,
} from "@/components/shared/filters";
import { PageHeader } from "@/components/shared/page-header";
import { ButtonLink } from "@/components/ui/button";
import { APPOINTMENT_STATUSES, APPOINTMENT_STATUS_LABELS } from "@/features/appointments/constants";
import { searchAppointments } from "@/features/appointments/queries";
import { getStaff } from "@/features/staff/queries";
import { countOf } from "@/lib/format";
import { oneOf, pageNumber, text, type SearchParams } from "@/lib/search-params";

export const metadata: Metadata = { title: "Appointments" };

/** Once a day is over, whatever is still open is waiting to be marked. */
const PAST_STATUSES = ["open", ...APPOINTMENT_STATUSES] as const;

export default async function AppointmentsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const team = await getStaff();
  const when = oneOf(params.when, ["upcoming", "past"], "upcoming");
  const search = {
    when,
    status: oneOf(params.status, when === "past" ? PAST_STATUSES : APPOINTMENT_STATUSES, null),
    staffId: oneOf(params.staff, team.map(({ id }) => id), null),
    text: text(params.q),
    page: pageNumber(params.page),
  };
  const { appointments, total, page, pageSize } = await searchAppointments(search);
  const filtered = Boolean(search.status || search.staffId || search.text);

  return (
    <FilterArea params={params}>
      <div className="flex flex-col gap-6">
        <PageHeader
          title="Appointments"
          description={`${countOf(total, "appointment")} ${search.when === "upcoming" ? "from today on" : "before today"}`}
        >
          <NewAppointmentButton />
        </PageHeader>

        <div className="flex flex-wrap items-center gap-2">
          <FilterTabs
            name="when"
            label="Which appointments"
            value={search.when}
            options={[
              { value: "upcoming", label: "Upcoming" },
              { value: "past", label: "Past" },
            ]}
          />
          <FilterSearch
            label="Search by customer"
            placeholder="Name, email or phone"
            className="min-w-56 flex-1 sm:max-w-xs"
          />
          <FilterSelect
            name="status"
            label="Status"
            anyLabel="Any status"
            value={search.status}
            options={(when === "past" ? PAST_STATUSES : APPOINTMENT_STATUSES).map((status) => ({
              value: status,
              label: status === "open" ? "Not marked yet" : APPOINTMENT_STATUS_LABELS[status],
            }))}
          />
          {team.length > 1 && (
            <FilterSelect
              name="staff"
              label="Staff member"
              anyLabel="Everyone"
              value={search.staffId}
              options={team.map(({ id, name }) => ({ value: id, label: name }))}
            />
          )}
        </div>

        <FilterResults className="flex flex-col gap-6">
          {appointments.length > 0 ? (
            <>
              <AppointmentsByDay
                appointments={appointments}
                order={when === "past" ? "latest first" : "soonest first"}
              />
              <Pagination page={page} pageSize={pageSize} total={total} />
            </>
          ) : filtered ? (
            <EmptyState
              icon={SearchX}
              title="No appointments match"
              description="Try fewer filters, or look under the other tab."
            >
              <ButtonLink
                href={search.when === "past" ? "/appointments?when=past" : "/appointments"}
                variant="outline"
                className="mt-2"
              >
                Clear filters
              </ButtonLink>
            </EmptyState>
          ) : search.when === "upcoming" ? (
            <EmptyState
              icon={CalendarPlus}
              title="Nothing coming up"
              description="Appointments you book, and ones customers make online, are listed here."
            >
              <NewAppointmentButton className="mt-2">Book an appointment</NewAppointmentButton>
            </EmptyState>
          ) : (
            <EmptyState
              icon={History}
              title="No past appointments"
              description="Appointments move here the day after they happen."
            />
          )}
        </FilterResults>
      </div>
    </FilterArea>
  );
}
