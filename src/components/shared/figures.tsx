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
export function Figures({ items, className }: { items: Figure[]; className?: string }) {
  return (
    <dl
      className={cn(
        // The gap lets the border colour show through as hairlines.
        "grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-flow-col sm:auto-cols-fr sm:grid-cols-none",
        className
      )}
    >
      {items.map(({ label, value, note }, index) => (
        <div
          key={label}
          className={cn(
            "flex flex-col bg-background px-4 py-3",
            // An odd one out takes the whole last row on a phone.
            index === items.length - 1 && index % 2 === 0 && "max-sm:col-span-2"
          )}
        >
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="text-xl font-semibold tracking-tight tabular-nums">{value}</dd>
          {note && <dd className="text-xs text-muted-foreground">{note}</dd>}
        </div>
      ))}
    </dl>
  );
}
