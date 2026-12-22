import { cn } from "@/lib/utils";

export type Figure = {
  label: string;
  value: React.ReactNode;
  /** What it is out of, or how it compares. */
  note?: React.ReactNode;
};

/**
 * A few numbers that belong together, in one strip. They are read as a set,
 * so they share a frame instead of each getting a card of its own.
 */
export function Figures({ items }: { items: Figure[] }) {
  return (
    <div className="@container">
      {/* The gap lets the border colour show through as hairlines. */}
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border @2xl:auto-cols-fr @2xl:grid-flow-col @2xl:grid-cols-none">
        {items.map(({ label, value, note }, index) => (
          <div
            key={label}
            className={cn(
              "flex flex-col bg-background px-4 py-3",
              // An odd one out takes the whole last row where there are two columns.
              index === items.length - 1 && index % 2 === 0 && "@max-2xl:col-span-2"
            )}
          >
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="text-xl font-semibold tracking-tight">{value}</dd>
            {note && <dd className="text-xs text-muted-foreground">{note}</dd>}
          </div>
        ))}
      </dl>
    </div>
  );
}
