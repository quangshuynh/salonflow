/** The way forward. On a phone it stays in reach at the bottom of the screen. */
export function StepActions({
  summary,
  children,
}: {
  /** What has been chosen, for phones, where there is no card alongside. */
  summary?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 mt-2 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:border-0 lg:bg-transparent lg:px-0 lg:py-0">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0 text-sm lg:hidden">{summary}</div>
        <div className="flex shrink-0 items-center gap-3">{children}</div>
      </div>
    </div>
  );
}
