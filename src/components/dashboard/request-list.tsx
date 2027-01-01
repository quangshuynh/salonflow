"use client";

import { useRef, useState, useTransition } from "react";

import { useAppointmentDesk } from "@/components/appointments/appointment-desk";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { FormError } from "@/components/shared/form-error";
import { useTimeZone } from "@/components/shared/salon-clock";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { updateAppointmentStatus } from "@/features/appointments/actions";
import { seenAs } from "@/features/appointments/helpers";
import { attempt } from "@/lib/attempt";
import { countOf, formatDay, formatTime } from "@/lib/format";
import { toZoned } from "@/lib/time";
import type { AppointmentRequest, AppointmentStatus } from "@/types";

/** Bookings made online that the salon still has to say yes or no to. */
export function RequestList({ requests }: { requests: AppointmentRequest[] }) {
  const heading = useRef<HTMLHeadingElement>(null);
  // Answering the last one leaves a line saying so, where focus can go.
  const [answered, setAnswered] = useState(false);
  if (requests.length === 0 && !answered) return null;

  return (
    <section aria-labelledby="requests" className="flex flex-col gap-2">
      <h2 id="requests" ref={heading} tabIndex={-1} className="font-medium outline-none">
        {requests.length === 0
          ? "Every request is answered"
          : `${countOf(requests.length, "request")} to answer`}
      </h2>
      {requests.length > 0 && (
        <ul className="@container divide-y divide-amber-600/20 rounded-xl border border-amber-600/40 bg-amber-50 dark:divide-amber-300/15 dark:border-amber-300/25 dark:bg-amber-950/25">
          {requests.map((request) => (
            <Request
              key={request.id}
              request={request}
              headingRef={heading}
              onAnswered={() => setAnswered(true)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function Request({
  request,
  headingRef,
  onAnswered,
}: {
  request: AppointmentRequest;
  /** Where focus goes: the row is about to leave, and its buttons with it. */
  headingRef: React.RefObject<HTMLHeadingElement | null>;
  onAnswered: () => void;
}) {
  const timeZone = useTimeZone();
  const toast = useToast();
  const { view } = useAppointmentDesk();
  const [pending, startTransition] = useTransition();
  const [declining, setDeclining] = useState(false);
  const [error, setError] = useState<{ message: string } | null>(null);

  const { id, customer, service, staff, startsAt, isFirstVisit } = request;
  const { date } = toZoned(Date.parse(startsAt), timeZone);
  const when = `${formatDay(date, "long")} at ${formatTime(startsAt, timeZone)}`;

  /** Why it couldn't be answered, if there is still something here to answer. */
  async function answer(status: AppointmentStatus, done: string): Promise<{ error?: string }> {
    const { error: refused, changed } = await attempt(
      updateAppointmentStatus({ appointmentId: id, status, seen: seenAs(request) })
    );
    if (refused && !changed) return { error: refused };
    // The list has come back up to date, perhaps without this row to say so.
    toast.add(
      changed
        ? { title: `${customer.name}'s request has changed in the meantime` }
        : { title: `${done} ${customer.name}`, description: when }
    );
    onAnswered();
    return {};
  }

  function confirm() {
    setError(null);
    startTransition(async () => {
      const result = await answer("confirmed", "Confirmed");
      if (result.error) setError({ message: result.error });
      else headingRef.current?.focus();
    });
  }

  return (
    <li className="flex flex-col gap-3 px-4 py-2.5" aria-busy={pending}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="grid min-w-0 flex-1 basis-64 gap-x-4 text-sm @3xl:grid-cols-[1fr_1.3fr_1.5fr] @3xl:items-center">
          <p className="font-medium">
            <button
              type="button"
              onClick={() => view(request)}
              className="rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {customer.name}
            </button>
            {isFirstVisit && (
              <span className="font-normal text-muted-foreground"> (first visit)</span>
            )}
          </p>
          <p>{when}</p>
          <p className="text-muted-foreground">
            {service.name} with {staff.name}
          </p>
        </div>
        <div className="flex gap-2">
          <Button disabled={pending} onClick={confirm}>
            {pending ? "Confirming…" : "Confirm"}
            <span className="sr-only"> {customer.name}</span>
          </Button>
          <Button variant="outline" disabled={pending} onClick={() => setDeclining(true)}>
            Decline<span className="sr-only"> {customer.name}</span>
          </Button>
        </div>
      </div>
      <FormError error={error} />
      <ConfirmDialog
        open={declining}
        onOpenChange={setDeclining}
        title={`Decline ${customer.name}'s request?`}
        description="The time opens up for someone else, and their booking page will say it was cancelled."
        confirmLabel="Decline"
        dismissLabel="Keep it"
        focusAfter={headingRef}
        onConfirm={() => answer("cancelled", "Declined")}
      />
    </li>
  );
}
