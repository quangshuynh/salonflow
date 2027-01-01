import { quietButton } from "@/components/booking/text-link";
import { cn } from "@/lib/utils";

export type CardLine = {
  /** The words printed on the card. */
  label: "For" | "With" | "On" | "At";
  /** Null until it has been chosen, which leaves the line blank. */
  value: string | null;
  /** What a screen reader says changing it is about. */
  change?: { what: string; onClick: () => void };
};

/**
 * The card a salon hands you with your next visit written on it. While
 * somebody is booking, its lines fill in as they choose; once booked, it is
 * the thing they keep.
 */
export function AppointmentCard({
  salonName,
  lines,
  filling = false,
  cancelled = false,
  children,
  className,
}: {
  salonName: string;
  lines: CardLine[];
  /** Still being filled in, so each new value writes itself on. */
  filling?: boolean;
  /** Crossed out, as you would the card itself. */
  cancelled?: boolean;
  /** Under the lines: how long it takes and what it costs. */
  children?: React.ReactNode;
  className?: string;
}) {
  const Value = cancelled ? "s" : "span";
  return (
    <section
      aria-label="Your appointment"
      className={cn(
        "overflow-hidden rounded-xl border bg-card text-card-foreground shadow-md shadow-black/5 dark:shadow-none",
        className
      )}
    >
      <p className="bg-primary px-5 py-3.5 text-base font-semibold text-balance text-primary-foreground">
        {salonName}
      </p>
      <dl className="flex flex-col gap-2.5 px-5 pt-5 pb-4">
        {lines.map(({ label, value, change }) => (
          <div key={label} className="grid grid-cols-[2.75rem_1fr] items-baseline">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="flex min-h-8 items-baseline justify-between gap-3 border-b border-dotted border-foreground/35 pb-1">
              {value === null ? (
                // As tall as a filled line, so nothing moves when it is.
                <span className="text-base">
                  <span className="sr-only">Not chosen yet</span>&nbsp;
                </span>
              ) : (
                <Value
                  // A new value is a new element, so its entrance plays again.
                  key={value}
                  className={cn(
                    "min-w-0 text-base font-medium text-pretty",
                    filling &&
                      "motion-safe:animate-in motion-safe:duration-300 motion-safe:fade-in motion-safe:slide-in-from-left-1",
                    cancelled && "text-muted-foreground decoration-foreground/60"
                  )}
                >
                  {value}
                </Value>
              )}
              {value !== null && change && (
                <button
                  type="button"
                  onClick={change.onClick}
                  className={cn(quietButton, "-my-1")}
                >
                  Change<span className="sr-only"> {change.what}</span>
                </button>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {children && <div className="px-5 pb-5">{children}</div>}
    </section>
  );
}

/** How long, and how much. */
export function CardTotals({ duration, price }: { duration: string; price: string }) {
  return (
    <p className="flex items-baseline justify-between gap-4">
      <span className="text-sm text-muted-foreground">{duration}</span>
      <span className="text-lg font-semibold">{price}</span>
    </p>
  );
}
