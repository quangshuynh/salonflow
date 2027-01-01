"use client";

import { useState, useTransition } from "react";
import { MailX } from "lucide-react";

import { SaveRow } from "@/components/settings/save-row";
import { FormField } from "@/components/shared/form-field";
import { SelectField } from "@/components/shared/select-field";
import { FieldGroup } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import type { SampleEmail } from "@/features/notifications/samples";
import type { NotificationKind } from "@/features/notifications/types";
import { updateReminder } from "@/features/settings/actions";
import { useDraft } from "@/hooks/use-draft";
import { attempt } from "@/lib/attempt";
import { formatWait } from "@/lib/format";
import { REMINDER_CHOICES } from "@/lib/validations/settings";

const KIND_NAMES: Record<NotificationKind, string> = {
  requested: "Request sent",
  booked: "Booked",
  confirmed: "Confirmed",
  declined: "Declined",
  changed: "Changed",
  cancelled: "Cancelled",
  reminder: "Reminder",
};

export function CustomerEmail({
  delivered,
  reminderLeadMin,
  samples,
}: {
  /** Whether anything written here reaches customers. */
  delivered: boolean;
  reminderLeadMin: number | null;
  samples: SampleEmail[];
}) {
  return (
    <div className="flex flex-col gap-8">
      {!delivered && (
        <div className="flex gap-3 rounded-lg border px-4 py-3 text-sm">
          <MailX className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <p className="text-pretty">
            <strong className="font-medium">None of this is sent yet.</strong>{" "}
            SalonFlow isn&apos;t connected to an email service, so tell customers yourself for now.
            This is what they will get once it is.
          </p>
        </div>
      )}
      <ReminderForm current={reminderLeadMin} />
      <EmailPreview samples={samples} />
    </div>
  );
}

const OFF = "off";

function ReminderForm({ current }: { current: number | null }) {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [lead, setLead] = useDraft(current);
  const [error, setError] = useState<{ message: string } | null>(null);
  // Whatever is already set stays a choice, listed or not.
  const choices = [...new Set([...REMINDER_CHOICES, ...(current === null ? [] : [current])])];

  function save(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await attempt(updateReminder(lead));
      if (result.error) setError({ message: result.error });
      else toast.add({ title: lead === null ? "Reminders are off" : "Saved your reminder" });
    });
  }

  return (
    <form method="post" onSubmit={save} aria-busy={pending}>
      <FieldGroup>
        <FormField
          label="Remind customers"
          hint="Before confirmed appointments that were booked online."
        >
          {(field) => (
            <SelectField
              {...field}
              className="max-w-60"
              options={[
                { value: OFF, label: "Don't" },
                ...choices
                  .sort((a, b) => a - b)
                  .map((value) => ({ value: String(value), label: `${formatWait(value)} before` })),
              ]}
              value={lead === null ? OFF : String(lead)}
              onChange={(value) => setLead(value === OFF ? null : Number(value))}
            />
          )}
        </FormField>
        <SaveRow error={error} pending={pending} changed={lead !== current} />
      </FieldGroup>
    </form>
  );
}

/** Exactly what would go out, in a frame of its own so the app can't restyle it. */
function EmailPreview({ samples }: { samples: SampleEmail[] }) {
  const [kind, setKind] = useState(samples[0].kind);
  const shown = samples.find((sample) => sample.kind === kind) ?? samples[0];

  return (
    <div className="flex flex-col gap-3">
      <FormField label="Preview">
        {(field) => (
          <SelectField
            {...field}
            className="max-w-60"
            options={samples.map((sample) => ({
              value: sample.kind,
              label: KIND_NAMES[sample.kind],
            }))}
            value={shown.kind}
            onChange={(value) => setKind(value as NotificationKind)}
          />
        )}
      </FormField>
      <div className="overflow-hidden rounded-lg border">
        <p className="border-b px-4 py-2.5 text-sm">
          <span className="text-muted-foreground">Subject: </span>
          {shown.subject}
        </p>
        <iframe
          title={`${KIND_NAMES[shown.kind]} email`}
          srcDoc={shown.html}
          // No scripts, and links that lead nowhere.
          sandbox=""
          className="block h-[34rem] w-full bg-white"
        />
      </div>
    </div>
  );
}
