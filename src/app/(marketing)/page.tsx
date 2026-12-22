import { FeaturesSection } from "@/components/marketing/features-section";
import { PricingSection } from "@/components/marketing/pricing-section";
import { START } from "@/components/marketing/start";
import { ButtonLink } from "@/components/ui/button";

/** What becomes of one appointment. No figures: there is nothing to base any on. */
const STAGES: [stage: string, detail: string][] = [
  ["Booked online", "A service, a person and a time that's really free."],
  ["On one calendar", "Every chair at a glance, by the day or the week."],
  ["In your reports", "Takings and no-shows, without a spreadsheet."],
];

export default function HomePage() {
  return (
    <>
      <section className="mx-auto w-full max-w-5xl px-4 pt-16 pb-16 text-center sm:px-6 sm:pt-24 sm:pb-20">
        <p className="mx-auto w-fit rounded-full border px-3 py-1 text-xs text-muted-foreground">
          Built for salons, barbershops, spas, and studios
        </p>
        <h1 className="mx-auto mt-6 max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
          Run your salon&apos;s whole day from one screen
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-base text-pretty text-muted-foreground sm:text-lg">
          Customers book online, every appointment lands on one calendar,
          and your team can stay behind the chair.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row sm:flex-wrap">
          <ButtonLink href={START.href} size="lg" className="w-full sm:w-auto">
            {START.label}
          </ButtonLink>
          <ButtonLink
            href={START.second.href}
            size="lg"
            variant="outline"
            className="w-full sm:w-auto"
          >
            {START.second.label}
          </ButtonLink>
        </div>
        <p className="mt-4 text-xs text-muted-foreground">{START.note}</p>
        <dl className="mx-auto mt-12 grid max-w-3xl grid-cols-1 gap-6 border-t pt-8 text-left sm:mt-16 sm:grid-cols-3 sm:text-center">
          {STAGES.map(([stage, detail]) => (
            <div key={stage}>
              <dt className="font-semibold tracking-tight">{stage}</dt>
              <dd className="mt-1 text-sm text-pretty text-muted-foreground">{detail}</dd>
            </div>
          ))}
        </dl>
      </section>

      <FeaturesSection />
      <PricingSection />

      <section className="mx-auto w-full max-w-5xl px-4 py-16 text-center sm:px-6 sm:py-20">
        <h2 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
          Ready to leave the paper book behind?
        </h2>
        <p className="mx-auto mt-3 max-w-md text-pretty text-muted-foreground">{START.closing}</p>
        <ButtonLink href={START.href} size="lg" className="mt-8 w-full sm:w-auto">
          {START.label}
        </ButtonLink>
      </section>
    </>
  );
}
