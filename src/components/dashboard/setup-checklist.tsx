import Link from "next/link";
import { Check } from "lucide-react";

import type { SetupStep } from "@/features/settings/setup";
import { cn } from "@/lib/utils";

/** What is left before customers can book; gone once there is nothing. */
export function SetupChecklist({ steps }: { steps: SetupStep[] }) {
  const done = steps.filter((step) => step.done).length;
  const next = steps.find((step) => !step.done);
  if (!next) return null;

  return (
    <section aria-labelledby="setup" className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="setup" className="font-medium">
          Get ready for bookings
        </h2>
        <p className="text-sm text-muted-foreground">
          {done} of {steps.length} done
        </p>
      </div>
      <ol className="divide-y rounded-xl border">
        {steps.map((step, index) => (
          <li
            key={step.id}
            className={cn(
              "flex items-start gap-3 px-4 py-3 text-sm",
              !step.done && step !== next && "text-muted-foreground"
            )}
          >
            <span
              className={cn(
                "mt-px flex size-5 shrink-0 items-center justify-center rounded-full border text-xs font-medium tabular-nums",
                step.done && "border-primary bg-primary text-primary-foreground"
              )}
              aria-hidden
            >
              {step.done ? <Check className="size-3" /> : index + 1}
            </span>
            <span className="min-w-0 flex-1">
              {step.done ? (
                <>
                  {step.title}
                  <span className="sr-only"> (done)</span>
                </>
              ) : (
                <>
                  <Link
                    href={step.href}
                    className="rounded-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {step.title}
                  </Link>
                  <span className="block text-muted-foreground">{step.why}</span>
                </>
              )}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
