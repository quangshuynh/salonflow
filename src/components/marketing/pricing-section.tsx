import { Check, Clock } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { PLANS } from "@/features/account/plans";
import { cn } from "@/lib/utils";

export function PricingSection() {
  return (
    <section id="pricing" className="scroll-mt-14 border-t bg-muted/30">
      <div className="mx-auto w-full max-w-5xl px-4 py-16 sm:px-6 sm:py-20">
        <div className="mx-auto max-w-xl text-center">
          <h2 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
            Simple pricing that scales with your chairs
          </h2>
          <p className="mt-3 text-pretty text-muted-foreground">
            What we plan to charge at launch. Nothing can be bought yet, and
            everything not marked as planned is open in the demo.
          </p>
        </div>
        <div className="mt-10 grid gap-4 sm:mt-12 sm:gap-6 lg:grid-cols-3">
          {PLANS.map((tier) => (
            <div
              key={tier.id}
              className={cn(
                "flex flex-col rounded-xl border bg-background p-6",
                tier.highlighted && "border-primary shadow-sm"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-medium">{tier.name}</h3>
                {tier.highlighted && <Badge>Recommended</Badge>}
              </div>
              <p className="mt-4">
                <span className="text-3xl font-semibold tracking-tight">
                  ${tier.price}
                </span>
                <span className="text-sm text-muted-foreground"> /month</span>
              </p>
              <p className="mt-2 text-sm text-muted-foreground">
                {tier.description}
              </p>
              {/* Grows so the CTA sits on a shared baseline across tiers. */}
              <ul className="mt-6 flex flex-1 flex-col gap-2.5 text-sm">
                {tier.features.map(({ label, planned }) => (
                  <li key={label} className="flex items-start gap-2">
                    {planned ? (
                      <Clock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                    ) : (
                      <Check className="mt-0.5 size-4 shrink-0 text-primary-text" aria-hidden />
                    )}
                    <span>
                      {label}
                      {planned && <span className="text-muted-foreground"> (planned)</span>}
                    </span>
                  </li>
                ))}
              </ul>
              <ButtonLink
                href="/dashboard"
                className="mt-8"
                variant={tier.highlighted ? "default" : "outline"}
                aria-label={`Explore the demo — ${tier.name} plan`}
              >
                Explore the demo
              </ButtonLink>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
