import { planName, PREVIEW } from "@/features/account/plans";
import { countOf } from "@/lib/format";

/** The plan a salon is on and how much of it is used. Nothing here can be bought. */
export function PlanSummary({
  plan,
  staffLimit,
  teamSize,
}: {
  plan: string;
  staffLimit: number | null;
  /** People who currently work there. */
  teamSize: number;
}) {
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className="text-base font-medium">{planName(plan)}</p>
      <p>
        {staffLimit === null
          ? `${countOf(teamSize, "person", "people")} on your team, and no limit to how many.`
          : `${teamSize} of ${countOf(staffLimit, "person", "people")} on your team.`}
      </p>
      <p className="text-pretty text-muted-foreground">
        {plan === PREVIEW && "Everything SalonFlow does today is included. "}
        You aren&apos;t charged for anything: SalonFlow can&apos;t take payments yet, and has no
        card details of yours.
      </p>
    </div>
  );
}
