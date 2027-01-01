"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { CalendarClock, Mail, Phone, RotateCcw } from "lucide-react";

import { HistoryList } from "@/components/appointments/history-list";
import { MoveForm } from "@/components/appointments/move-form";
import { StatusBadge } from "@/components/appointments/status";
import { TimeWarningNotice } from "@/components/appointments/time-warning";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { FormError } from "@/components/shared/form-error";
import { FormField } from "@/components/shared/form-field";
import { useNow, useTimeZone } from "@/components/shared/salon-clock";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import {
  loadAppointment,
  saveAppointmentNote,
  updateAppointmentStatus,
  type ActionResult,
  type AppointmentDetails,
} from "@/features/appointments/actions";
import type { TimeWarning } from "@/features/appointments/conflicts";
import { isOpenStatus } from "@/features/appointments/constants";
import { seenAs } from "@/features/appointments/helpers";
import type { BookingOptions } from "@/features/appointments/options";
import type { StaffTimeProblem } from "@/features/scheduling/types";
import { attempt } from "@/lib/attempt";
import {
  formatDay,
  formatDuration,
  formatMoney,
  formatTimeRange,
  sentence,
  telHref,
} from "@/lib/format";
import { todayIn, toZoned } from "@/lib/time";
import type { AppointmentStatus, AppointmentWithRelations } from "@/types";

type AppointmentSheetProps = {
  appointmentId: string | null;
  /** What the page already knows, shown while the rest loads. */
  known: AppointmentWithRelations | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  options: BookingOptions;
  onMoved: (appointment: AppointmentWithRelations, to: { date: string }) => void;
};

/** A note as typed so far, or undefined while it is as it was saved. */
type Draft = string | undefined;

export function AppointmentSheet({
  appointmentId,
  known,
  open,
  onOpenChange,
  options,
  onMoved,
}: AppointmentSheetProps) {
  // Notes not saved yet, by appointment. Kept here, they are still there after
  // looking something up elsewhere, or closing the panel by accident.
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="gap-0 overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        {appointmentId && (
          <Appointment
            key={appointmentId}
            id={appointmentId}
            known={known}
            options={options}
            onMoved={onMoved}
            draft={drafts[appointmentId]}
            onDraft={(change) =>
              setDrafts((all) => ({ ...all, [appointmentId]: change(all[appointmentId]) }))
            }
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function Appointment({
  id,
  known,
  options,
  onMoved,
  draft,
  onDraft,
}: {
  id: string;
  known: AppointmentWithRelations | null;
  draft: Draft;
  onDraft: (change: (draft: Draft) => Draft) => void;
} & Pick<AppointmentSheetProps, "options" | "onMoved">) {
  const [details, setDetails] = useState<Partial<AppointmentDetails> & ActionResult>({});
  const [moving, setMoving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await attempt(loadAppointment(id));
    // Keep showing what was there if a later refresh fails.
    setDetails((before) => (result.error ? { ...before, error: result.error } : result));
  }, [id]);
  useEffect(() => {
    let current = true;
    void attempt(loadAppointment(id)).then((result) => current && setDetails(result));
    return () => {
      current = false;
    };
  }, [id]);

  // The button that changed the status went with the old one, so carry on
  // from the new status, once it's there to be read out.
  const status = useRef<HTMLParagraphElement>(null);
  const [changes, setChanges] = useState(0);
  useEffect(() => {
    if (changes > 0) status.current?.focus();
  }, [changes]);

  const appointment = details.appointment ?? known;
  if (!appointment) {
    return (
      <SheetHeader>
        <SheetTitle>Appointment</SheetTitle>
        {details.error ? (
          <div role="alert" className="flex flex-col items-start gap-2">
            <p>{details.error}</p>
            <RetryButton onClick={load} />
          </div>
        ) : (
          <SheetDescription render={<div />} className="flex flex-col gap-2">
            <span className="sr-only">Loading the appointment</span>
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-4 w-32" />
          </SheetDescription>
        )}
      </SheetHeader>
    );
  }

  if (moving) {
    return (
      <>
        <SheetHeader className="border-b pr-12">
          <SheetTitle>Move {appointment.customer.name}&apos;s appointment</SheetTitle>
          <SheetDescription>{appointment.service.name}</SheetDescription>
        </SheetHeader>
        <div className="p-4">
          <MoveForm
            appointment={appointment}
            options={options}
            onCancel={() => setMoving(false)}
            onChanged={(message) => {
              setMoving(false);
              setProblem(message);
              void load();
            }}
            onMoved={(to) => {
              setMoving(false);
              void load();
              onMoved(appointment, to);
            }}
          />
        </div>
      </>
    );
  }

  return (
    <>
      <Summary appointment={appointment} statusRef={status} />
      <Actions
        appointment={appointment}
        statusRef={status}
        problem={problem}
        onProblem={setProblem}
        onAnswer={async (accepted) => {
          await load();
          if (accepted) setChanges((count) => count + 1);
        }}
        onMove={() => {
          setProblem(null);
          setMoving(true);
        }}
      />
      <Notes appointment={appointment} draft={draft} onDraft={onDraft} onSaved={load} />
      <section aria-labelledby="appointment-history" className="flex flex-col gap-3 border-t p-4">
        <h3 id="appointment-history" className="font-medium">
          History
        </h3>
        {details.events ? (
          <HistoryList events={details.events} team={options.team} />
        ) : details.error ? (
          <div role="alert" className="flex flex-col items-start gap-2 text-sm">
            <p>{details.error}</p>
            <RetryButton onClick={load} />
          </div>
        ) : (
          <div role="status" className="flex flex-col gap-2">
            <span className="sr-only">Loading history</span>
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-4 w-56" />
          </div>
        )}
      </section>
    </>
  );
}

function RetryButton({ onClick }: { onClick: () => void }) {
  return (
    <Button type="button" variant="outline" size="sm" onClick={onClick}>
      <RotateCcw data-icon="inline-start" />
      Try again
    </Button>
  );
}

function Summary({
  appointment,
  statusRef,
}: {
  appointment: AppointmentWithRelations;
  statusRef: React.RefObject<HTMLParagraphElement | null>;
}) {
  const timeZone = useTimeZone();
  const { customer, service, staff, startsAt, endsAt, price } = appointment;
  const { date } = toZoned(Date.parse(startsAt), timeZone);
  const length = (Date.parse(endsAt) - Date.parse(startsAt)) / 60_000;
  const phone = appointment.contactPhone ?? customer.phone;
  // What they typed when booking, when it isn't how they are known here.
  const alias =
    appointment.contactName && appointment.contactName !== customer.name
      ? appointment.contactName
      : null;

  return (
    <SheetHeader className="gap-4">
      <div className="flex flex-col items-start gap-2 pr-10">
        <p ref={statusRef} tabIndex={-1} className="outline-none">
          <StatusBadge status={appointment.status} />
        </p>
        <SheetTitle className="text-xl font-semibold tracking-tight">
          <Link
            href={`/customers/${customer.id}`}
            className="rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {customer.name}
          </Link>
        </SheetTitle>
        {alias && <p className="text-muted-foreground">Booked as {alias}</p>}
      </div>
      <SheetDescription render={<div />} className="text-foreground">
        <p className="text-base font-medium">{formatDay(date, "full")}</p>
        <p className="text-base">{formatTimeRange(startsAt, endsAt, timeZone)}</p>
        <p className="mt-2">
          {service.name} with {staff.name}
        </p>
        <p className="text-muted-foreground">
          {formatDuration(length)}, {formatMoney(price)}
          {appointment.staffRequested === false && ". They were happy with anyone."}
          {appointment.staffRequested === true && sentence(`. They asked for ${staff.name}`)}
        </p>
      </SheetDescription>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {phone && (
          <a className="inline-flex items-center gap-1.5 underline underline-offset-4" href={telHref(phone)}>
            <Phone className="size-4 text-muted-foreground" aria-hidden />
            {phone}
          </a>
        )}
        {customer.email && (
          <a
            className="inline-flex min-w-0 items-center gap-1.5 underline underline-offset-4"
            href={`mailto:${customer.email}`}
          >
            <Mail className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="truncate">{customer.email}</span>
          </a>
        )}
      </div>
    </SheetHeader>
  );
}

type StatusAction = {
  status: AppointmentStatus;
  label: string;
  variant: "default" | "outline";
};

/** What can be done next, most likely first. */
function nextSteps(
  status: AppointmentStatus,
  { dayHasCome, hasBegun }: { dayHasCome: boolean; hasBegun: boolean }
): StatusAction[] {
  const outcomes: StatusAction[] = [
    { status: "completed", label: "Mark completed", variant: hasBegun ? "default" : "outline" },
    { status: "no-show", label: "Mark as no-show", variant: "outline" },
  ];
  switch (status) {
    case "pending":
      return [
        { status: "confirmed", label: "Confirm", variant: "default" },
        ...(dayHasCome ? outcomes.map((step) => ({ ...step, variant: "outline" as const })) : []),
      ];
    case "confirmed":
      return dayHasCome ? outcomes : [];
    default:
      return [{ status: "confirmed", label: "Put back to confirmed", variant: "outline" }];
  }
}

function Actions({
  appointment,
  statusRef,
  problem,
  onProblem,
  onAnswer,
  onMove,
}: {
  appointment: AppointmentWithRelations;
  statusRef: React.RefObject<HTMLParagraphElement | null>;
  /** Why the last thing asked of it didn't happen. */
  problem: string | null;
  onProblem: (message: string | null) => void;
  /** The change was made, or refused because it has moved on meanwhile. */
  onAnswer: (accepted: boolean) => Promise<void>;
  onMove: () => void;
}) {
  const timeZone = useTimeZone();
  const now = useNow();
  const [pending, startTransition] = useTransition();
  const [warning, setWarning] = useState<TimeWarning | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const { status, customer } = appointment;
  const open = isOpenStatus(status);
  const start = Date.parse(appointment.startsAt);
  const when = {
    dayHasCome: toZoned(start, timeZone).date <= todayIn(timeZone, now),
    hasBegun: start <= now,
  };
  const ending = status === "pending" ? "Decline" : "Cancel appointment";

  const change = (next: AppointmentStatus, accepted?: StaffTimeProblem[]) =>
    updateAppointmentStatus({
      appointmentId: appointment.id,
      status: next,
      seen: seenAs(appointment),
      accepted,
    });

  function apply(next: AppointmentStatus, accepted?: StaffTimeProblem[]) {
    onProblem(null);
    startTransition(async () => {
      const result = await attempt(change(next, accepted));
      setWarning(result.warning ?? null);
      if (result.warning) return;
      if (result.error) onProblem(result.error);
      await onAnswer(!result.error);
    });
  }

  return (
    <div className="flex flex-col gap-3 border-t p-4" aria-busy={pending}>
      <FormError error={problem ? { message: problem } : null} />
      {warning && (
        <TimeWarningNotice
          warning={warning}
          advice="Put this one back as well if there is room for both."
          confirmLabel="Put back anyway"
          pending={pending}
          onConfirm={() => apply("confirmed", warning.problems)}
        />
      )}
      <div className="flex flex-wrap gap-2">
        {nextSteps(status, when).map((step) => (
          <Button
            key={step.status}
            variant={step.variant}
            disabled={pending}
            onClick={() => apply(step.status)}
          >
            {step.label}
          </Button>
        ))}
        {open && (
          <>
            <Button variant="outline" disabled={pending} onClick={onMove}>
              <CalendarClock data-icon="inline-start" />
              Move
            </Button>
            <Button variant="destructive" disabled={pending} onClick={() => setCancelling(true)}>
              {ending}
            </Button>
          </>
        )}
      </div>
      <ConfirmDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title={`${ending === "Decline" ? "Decline" : "Cancel"} ${customer.name}'s appointment?`}
        description="The time opens up for someone else. The appointment stays in their history."
        confirmLabel={ending}
        dismissLabel="Keep it"
        focusAfter={statusRef}
        onConfirm={async () => {
          const result = await change("cancelled");
          await onAnswer(!result.error);
          if (!result.changed) return result;
          // What this was asking about is no longer so; the panel shows what is.
          onProblem(result.error ?? null);
          return {};
        }}
      />
    </div>
  );
}

function Notes({
  appointment,
  draft,
  onDraft,
  onSaved,
}: {
  appointment: AppointmentWithRelations;
  draft: Draft;
  onDraft: (change: (draft: Draft) => Draft) => void;
  onSaved: () => Promise<void>;
}) {
  const toast = useToast();
  const field = useRef<HTMLTextAreaElement>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<{ message?: string }>();
  const saved = appointment.staffNote ?? "";
  const note = draft ?? saved;
  const changed = note.trim() !== saved;

  function save(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    startTransition(async () => {
      const result = await attempt(saveAppointmentNote(appointment.id, note));
      if (result.error) return setError({ message: result.error });
      toast.add({ title: note.trim() ? "Saved your note" : "Removed your note" });
      // The button is about to go, and focus shouldn't go with it.
      field.current?.focus();
      await onSaved();
      // Unless they have gone on typing.
      onDraft((current) => (current === note ? undefined : current));
    });
  }

  return (
    <section aria-label="Notes" className="flex flex-col gap-4 border-t p-4">
      {appointment.customerNote && (
        <div className="flex flex-col gap-1">
          <h3 className="font-medium">From the customer</h3>
          <p className="text-pretty break-words whitespace-pre-line">{appointment.customerNote}</p>
        </div>
      )}
      <form onSubmit={save} className="flex flex-col items-start gap-2">
        <FormField label="Your note" hint="Only your team sees this." error={error}>
          {(control) => (
            <Textarea
              {...control}
              ref={field}
              value={note}
              rows={2}
              onChange={(event) => onDraft(() => event.target.value)}
            />
          )}
        </FormField>
        {changed && (
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? "Saving…" : "Save note"}
          </Button>
        )}
      </form>
    </section>
  );
}
