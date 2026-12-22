import { Check } from "lucide-react";

import { performersOf } from "@/features/booking/selection";
import type { BookableService, SalonPage } from "@/features/booking/types";
import { SERVICE_CATEGORY_LABELS } from "@/features/services/constants";
import { formatDuration, formatMoney } from "@/lib/format";

/** The menu, under the headings the salon uses. */
export function ServiceStep({
  salon,
  chosen,
  hrefFor,
  onChoose,
}: {
  salon: SalonPage;
  chosen: BookableService | null;
  /** Real addresses, so a service can be opened in a new tab or shared. */
  hrefFor: (service: BookableService) => string;
  onChoose: (service: BookableService) => void;
}) {
  const menu = new Map<BookableService["category"], BookableService[]>();
  for (const service of salon.services) {
    // Something nobody does can't be booked, so it isn't offered.
    if (performersOf(salon, service.id).length === 0) continue;
    menu.set(service.category, [...(menu.get(service.category) ?? []), service]);
  }
  if (menu.size === 0) {
    return <p className="text-muted-foreground">Nothing can be booked online here yet.</p>;
  }

  return (
    <div className="flex flex-col gap-8">
      {[...menu].map(([category, services]) => (
        <section key={category} aria-labelledby={`menu-${category}`}>
          <h3 id={`menu-${category}`} className="border-b pb-2 text-sm text-muted-foreground">
            {SERVICE_CATEGORY_LABELS[category]}
          </h3>
          <ul className="divide-y">
            {services.map((service) => {
              const { id, name, description, durationMin, price } = service;
              return (
                <li key={id}>
                  <a
                    href={hrefFor(service)}
                    onClick={(event) => {
                      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                      event.preventDefault();
                      onChoose(service);
                    }}
                    aria-current={id === chosen?.id ? "true" : undefined}
                    className="-mx-3 grid grid-cols-[1fr_auto] gap-x-6 gap-y-0.5 rounded-lg px-3 py-4 outline-none hover:bg-primary/8 focus-visible:ring-3 focus-visible:ring-ring/50 dark:hover:bg-primary/25"
                  >
                    <span className="flex items-center gap-2 font-medium">
                      {name}
                      {id === chosen?.id && (
                        <Check className="size-4 text-primary-text" aria-label="Chosen" />
                      )}
                    </span>
                    <span className="text-right font-medium tabular-nums">
                      {formatMoney(price)}
                    </span>
                    <span className="text-sm text-pretty text-muted-foreground">
                      {description}
                    </span>
                    <span className="text-right text-sm whitespace-nowrap text-muted-foreground">
                      {formatDuration(durationMin)}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
