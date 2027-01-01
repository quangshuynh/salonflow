import { Check, Users } from "lucide-react";

import type { BookableStaff } from "@/features/booking/types";
import { STAFF_ROLE_LABELS } from "@/features/staff/constants";
import { getInitials } from "@/lib/utils";

/** Who to see. Not minding comes first: it leaves the most times open. */
export function StaffStep({
  performers,
  chosen,
  onChoose,
}: {
  performers: BookableStaff[];
  /** Undefined until they've said; null for anyone. */
  chosen: BookableStaff | null | undefined;
  onChoose: (staff: BookableStaff | null) => void;
}) {
  return (
    <ul className="divide-y border-y">
      <Choice
        icon={<Users className="size-5" aria-hidden />}
        name="Anyone available"
        detail="The most times to choose from. You'll see whoever has the most room that day."
        chosen={chosen === null}
        onChoose={() => onChoose(null)}
      />
      {performers.map((person) => (
        <Choice
          key={person.id}
          icon={getInitials(person.name)}
          name={person.name}
          detail={STAFF_ROLE_LABELS[person.role]}
          chosen={chosen?.id === person.id}
          onChoose={() => onChoose(person)}
        />
      ))}
    </ul>
  );
}

function Choice({
  icon,
  name,
  detail,
  chosen,
  onChoose,
}: {
  icon: React.ReactNode;
  name: string;
  detail: string;
  chosen: boolean;
  onChoose: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onChoose}
        aria-current={chosen ? "true" : undefined}
        className="group -mx-3 flex w-[calc(100%+1.5rem)] items-center gap-4 rounded-lg px-3 py-4 text-left outline-none hover:bg-primary/8 focus-visible:ring-3 focus-visible:ring-ring/50 dark:hover:bg-primary/25"
      >
        <span
          aria-hidden
          // One tint on another would leave the initials too faint to read.
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-medium text-primary-text group-hover:bg-background dark:bg-primary/40 dark:group-hover:bg-primary/40"
        >
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{name}</span>
          <span className="block text-sm text-pretty text-muted-foreground">{detail}</span>
        </span>
        {chosen && <Check className="size-4 shrink-0 text-primary-text" aria-label="Chosen" />}
      </button>
    </li>
  );
}
