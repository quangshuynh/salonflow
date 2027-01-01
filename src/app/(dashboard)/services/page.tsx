import type { Metadata } from "next";
import { Scissors } from "lucide-react";

import { NewServiceButton } from "@/components/services/service-dialog";
import { ServiceRowActions } from "@/components/services/service-row-actions";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { groupServicesByCategory } from "@/features/services/helpers";
import { getServices } from "@/features/services/queries";
import { getStaff, getStaffServices } from "@/features/staff/queries";
import { countOf, formatDuration, formatMoney } from "@/lib/format";
import type { Service, StaffMember } from "@/types";

export const metadata: Metadata = { title: "Services" };

export default async function ServicesPage() {
  const [services, staff, performs] = await Promise.all([
    getServices(),
    getStaff(),
    getStaffServices(),
  ]);
  const team = staff.filter(({ isActive }) => isActive);
  const offered = services.filter(({ isActive }) => isActive);
  const retired = services.filter(({ isActive }) => !isActive);
  const row = (service: Service) => (
    <ServiceRow
      key={service.id}
      service={service}
      team={team}
      performedBy={staff.filter(({ id }) => performs[id]?.includes(service.id))}
    />
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Services" description={`${countOf(offered.length, "service")} on your menu`}>
        <NewServiceButton team={team} />
      </PageHeader>

      {services.length === 0 ? (
        <EmptyState
          icon={Scissors}
          title="Your menu is empty"
          description="Add what you offer, with how long it takes and what it costs."
        >
          <NewServiceButton team={team} className="mt-2" />
        </EmptyState>
      ) : (
        <>
          {groupServicesByCategory(offered).map(({ category, label, services: own }) => (
            <section
              key={category}
              aria-labelledby={`category-${category}`}
              className="flex flex-col gap-2"
            >
              <h2 id={`category-${category}`} className="font-medium">
                {label}
              </h2>
              <ul className="divide-y rounded-xl border">{own.map(row)}</ul>
            </section>
          ))}
          {retired.length > 0 && (
            <section aria-labelledby="off-menu" className="flex flex-col gap-2">
              <h2 id="off-menu" className="font-medium">
                Off the menu
              </h2>
              <ul className="divide-y rounded-xl border text-muted-foreground">
                {retired.map(row)}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function ServiceRow({
  service,
  team,
  performedBy,
}: {
  service: Service;
  team: StaffMember[];
  /** Those who have left included: they'd do it again if they came back. */
  performedBy: StaffMember[];
}) {
  const { name, description, durationMin, price, bufferBeforeMin, bufferAfterMin } = service;
  const buffer = bufferBeforeMin + bufferAfterMin;
  const performers = performedBy.filter(({ isActive }) => isActive);
  const who =
    performers.length === 0
      ? "Nobody performs it yet, so customers can't book it"
      : performers.length === team.length && team.length > 1
        ? "Everyone"
        : performers.map((member) => member.name).join(", ");

  return (
    <li className="flex items-start gap-3 py-3 pr-2 pl-4 text-sm">
      <div className="grid min-w-0 flex-1 gap-x-6 gap-y-1 sm:grid-cols-[1fr_auto]">
        <div className="min-w-0">
          <p className="font-medium">
            {name}
            {service.isActive && !service.onlineBooking && (
              <span className="font-normal text-muted-foreground"> (not online)</span>
            )}
          </p>
          {description && (
            <p className="line-clamp-2 max-w-prose text-pretty text-muted-foreground">
              {description}
            </p>
          )}
          <p className="text-muted-foreground">{who}</p>
        </div>
        <p className="flex gap-4 tabular-nums sm:flex-col sm:items-end sm:gap-0">
          <span className="font-medium">{formatMoney(price)}</span>
          <span className="text-muted-foreground">
            {formatDuration(durationMin)}
            {buffer > 0 && `, plus ${formatDuration(buffer)}`}
          </span>
        </p>
      </div>
      <ServiceRowActions
        service={service}
        performedBy={performedBy.map(({ id }) => id)}
        team={team}
      />
    </li>
  );
}
