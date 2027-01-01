/** Drawn beside the number it stands for, so it needs no label of its own. */
export function ShareBar({ share }: { share: number }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-chart-3/15" aria-hidden>
      <div
        className="h-full rounded-r-full bg-chart-3"
        style={{ width: `${Math.min(1, Math.max(0, share)) * 100}%` }}
      />
    </div>
  );
}
