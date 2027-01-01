import { cn } from "@/lib/utils";

/** The way forward. On a phone it stays in reach at the bottom of the screen. */
export function StepActions({
  summary,
  children,
}: {
  /**
   * What has been chosen, for phones, where there is no card alongside. Left
   * out where the page itself shows it, the button takes the whole width.
   */
  summary?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div data-slot="step-actions" className="sticky bottom-0 z-10 -mx-4 mt-2 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6 md:static md:mx-0 md:border-0 md:bg-transparent md:px-0 md:py-0">
      <div className="flex items-center justify-between gap-4">
        {summary && <div className="min-w-0 text-sm md:hidden">{summary}</div>}
        <div
          className={cn("flex shrink-0 items-center gap-3", !summary && "max-md:grow max-md:*:grow")}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
