import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { NewAppointmentButton } from "@/components/appointments/appointment-desk";
import { AppointmentList } from "@/components/appointments/appointment-list";
import { CustomerActions } from "@/components/customers/customer-actions";
import { BackLink } from "@/components/shared/back-link";
import { Figures } from "@/components/shared/figures";
import { getCustomerAppointments } from "@/features/appointments/queries";
import { getCustomerById } from "@/features/customers/queries";
import { getBusinessSettings, getNow } from "@/features/settings/queries";
import { formatDate, formatMoney } from "@/lib/format";
import { todayIn, zonedToInstant } from "@/lib/time";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const customer = await getCustomerById((await params).id);
  return { title: customer?.name ?? "Customer not found" };
}

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const customer = await getCustomerById((await params).id);
  if (!customer) notFound();

  const [appointments, { timeZone }, now] = await Promise.all([
    getCustomerAppointments(customer.id),
    getBusinessSettings(),
    getNow(),
  ]);
  const { id, name, email, phone } = customer;
  // Today counts as coming up until it is over, as in the appointment list.
  const today = zonedToInstant(todayIn(timeZone, now), 0, timeZone);
  const upcoming = appointments
    .filter(({ startsAt }) => Date.parse(startsAt) >= today)
    .reverse();
  const past = appointments.filter(({ startsAt }) => Date.parse(startsAt) < today);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <BackLink href="/customers">All customers</BackLink>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{name}</h1>
            <p className="flex flex-wrap gap-x-4 text-sm text-muted-foreground">
              {phone && (
                <a href={`tel:${phone}`} className="underline underline-offset-4">
                  {phone}
                </a>
              )}
              {email && (
                <a href={`mailto:${email}`} className="truncate underline underline-offset-4">
                  {email}
                </a>
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <CustomerActions customer={customer} />
            <NewAppointmentButton prefill={{ customer: { id, name, email, phone } }}>
              Book {name.split(" ")[0]}
            </NewAppointmentButton>
          </div>
        </div>
      </div>

      <Figures
        items={[
          { label: "Visits", value: customer.totalVisits },
          { label: "Spent", value: formatMoney(customer.totalSpent) },
          {
            label: "Last visit",
            value: customer.lastVisit ? formatDate(customer.lastVisit, timeZone) : "None yet",
          },
          { label: "No-shows", value: customer.noShows },
        ]}
      />

      <section aria-labelledby="coming-up" className="flex flex-col gap-2">
        <h2 id="coming-up" className="font-medium">
          Coming up
        </h2>
        {upcoming.length > 0 ? (
          <AppointmentList appointments={upcoming} by="service" />
        ) : (
          <p className="text-sm text-muted-foreground">Nothing booked.</p>
        )}
      </section>

      <section aria-labelledby="history" className="flex flex-col gap-2">
        <h2 id="history" className="font-medium">
          History
        </h2>
        {past.length > 0 ? (
          <AppointmentList appointments={past} by="service" />
        ) : (
          <p className="text-sm text-muted-foreground">No past appointments.</p>
        )}
      </section>
    </div>
  );
}
