import { ChevronDown, Clock, Mail, MapPin, Phone } from "lucide-react";

import { mapHref, telHref } from "@/components/booking/contact-links";
import { textLink } from "@/components/booking/text-link";
import { weeklyHours, type openingToday } from "@/features/booking/opening";
import { bookingPath } from "@/features/booking/paths";
import type { SalonPage } from "@/features/booking/types";
import { formatDays } from "@/lib/format";
import { cn } from "@/lib/utils";

function Detail({ icon: Icon, children }: { icon: typeof Clock; children: React.ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <Icon className="mt-1 size-4 shrink-0 text-primary-text" aria-hidden />
      <div className="min-w-0">{children}</div>
    </li>
  );
}

/** Who the customer is booking with, in full on the first step only. */
export function SalonHeader({
  salon,
  opening,
  compact,
}: {
  salon: SalonPage;
  opening: ReturnType<typeof openingToday>;
  compact: boolean;
}) {
  if (compact) {
    return (
      <header className="mb-6 border-b pb-4">
        <h1 className="text-lg font-semibold">
          <a href={bookingPath(salon.slug)} className={cn(textLink, "decoration-transparent")}>
            {salon.name}
          </a>
        </h1>
      </header>
    );
  }

  const { about, address, phone, email, hours, closures } = salon;
  return (
    <header className="mb-10">
      <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
        {salon.name}
      </h1>
      {about && <p className="mt-3 max-w-prose text-pretty text-muted-foreground">{about}</p>}
      <ul className="mt-5 flex flex-col gap-2.5">
        {hours.length > 0 && (
          <Detail icon={Clock}>
            <details className="group">
              <summary
                className={cn(
                  textLink,
                  "flex w-fit cursor-pointer list-none items-center gap-1 decoration-transparent [&::-webkit-details-marker]:hidden"
                )}
              >
                {opening.text}
                <ChevronDown
                  className="size-4 text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none"
                  aria-hidden
                />
                <span className="sr-only">All opening hours</span>
              </summary>
              <table className="mt-2 mb-1 text-sm">
                <tbody>
                  {weeklyHours(hours).map(({ weekday, name, hours: own }) => (
                    <tr key={weekday}>
                      <th scope="row" className="py-0.5 pr-6 text-left font-normal">
                        {name}
                      </th>
                      <td className="py-0.5 text-muted-foreground tabular-nums">
                        {own.length > 0 ? own.join(", ") : "Closed"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {closures.map(({ startsOn, endsOn, reason }) => (
                <p key={startsOn} className="text-sm text-muted-foreground">
                  Closed {formatDays(startsOn, endsOn)}
                  {reason && ` (${reason})`}
                </p>
              ))}
            </details>
          </Detail>
        )}
        {address && (
          <Detail icon={MapPin}>
            <a href={mapHref(address)} target="_blank" rel="noreferrer" className={textLink}>
              {address}
              <span className="sr-only"> (opens a map in a new tab)</span>
            </a>
          </Detail>
        )}
        {phone && (
          <Detail icon={Phone}>
            <a href={telHref(phone)} className={textLink}>
              {phone}
            </a>
          </Detail>
        )}
        {email && (
          <Detail icon={Mail}>
            <a href={`mailto:${email}`} className={cn(textLink, "break-all")}>
              {email}
            </a>
          </Detail>
        )}
      </ul>
    </header>
  );
}
