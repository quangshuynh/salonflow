"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import Link from "next/link";

import { AppointmentCard, CardTotals } from "@/components/booking/appointment-card";
import { ContactLinks } from "@/components/booking/contact-links";
import { StepActions } from "@/components/booking/step-actions";
import { TimePicker } from "@/components/booking/time-picker";
import { FormError } from "@/components/shared/form-error";
import { FormField } from "@/components/shared/form-field";
import { KeepFresh } from "@/components/shared/keep-fresh";
import { SelectField } from "@/components/shared/select-field";
import { Button } from "@/components/ui/button";
import { rescheduleBooking } from "@/features/booking/actions";
import { settle, UNANSWERED, type BookingResult } from "@/features/booking/errors";
import { managePath } from "@/features/booking/paths";
import type { BookableStaff, Booking } from "@/features/booking/types";
import { formatDay, formatDuration, formatMoney, formatTime, sentence } from "@/lib/format";
import { MINUTE_MS, todayIn, toZoned } from "@/lib/time";

const ANYONE = "any";

/** Another time for a booking that already exists. The old one holds until then. */
export function RescheduleForm({
  token,
  booking,
  performers,
  autoConfirm,
  now,
}: {
  token: string;
  booking: Booking;
  performers: BookableStaff[];
  autoConfirm: boolean;
  now: number;
}) {
  const router = useRouter();
  const { salon, service, staff, startsAt, endsAt, price } = booking;
  const { timeZone } = salon;
  const [who, setWho] = useState(() =>
    // They may have stopped doing this since; then anyone will have to do.
    booking.staffRequested && performers.some(({ id }) => id === staff.id) ? staff.id : ANYONE
  );
  const [next, setNext] = useState<string | null>(null);
  const [problem, setProblem] = useState<Extract<BookingResult, { ok: false }> | null>(null);
  const [round, setRound] = useState(0);
  const [pending, startTransition] = useTransition();

  const person = performers.find(({ id }) => id === who);
  const date = (instant: string) => toZoned(Date.parse(instant), timeZone).date;
  const day = (instant: string) => formatDay(date(instant), "long");
  /** Its own time is free to pick, but picking it changes nothing. */
  const unchanged = (chosen: string) =>
    Date.parse(chosen) === Date.parse(startsAt) && (!person || person.id === staff.id);

  function move(chosen: string) {
    setProblem(null);
    startTransition(async () => {
      const result = await settle(
        rescheduleBooking({ token, startsAt: chosen, staffId: person?.id ?? null }),
        UNANSWERED.change
      );
      if (result.ok) {
        // Still pending until the next page is there.
        startTransition(() => router.replace(`${managePath(token)}?moved=1`));
        return;
      }
      setProblem(result);
      if (result.reason === "slot_unavailable") {
        setNext(null);
        setRound((count) => count + 1);
      } else if (result.reason !== "failed") {
        // Too late, cancelled or paused meanwhile: this page sends them back.
        router.refresh();
      }
    });
  }

  return (
    <div className="grid gap-x-10 md:grid-cols-[minmax(0,1fr)_17rem] lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-x-16">
      <KeepFresh />
      <div className="max-w-xl min-w-0">
        <Link
          href={managePath(token)}
          className="mb-3 -ml-1 inline-flex min-h-8 items-center gap-1 rounded-sm pr-1 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <ChevronLeft className="size-4" aria-hidden />
          Your appointment
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
          Change your appointment
        </h1>
        <p className="mt-2 mb-6 text-pretty text-muted-foreground">
          {service.name} at {salon.name}, now on {day(startsAt)} at {formatTime(startsAt, timeZone)}{" "}
          {sentence(`with ${staff.name}`)} You keep that time until you pick another.
        </p>

        <FormError error={problem} className="mb-5">
          {problem?.reason === "too_many_changes" && (
            <ContactLinks phone={salon.phone} email={salon.email} />
          )}
        </FormError>

        {performers.length > 1 && (
          <FormField label="Who you see" className="mb-6 [&_label]:text-base">
            {(field) => (
              <SelectField
                {...field}
                className="h-11 text-base data-[size=default]:h-11"
                value={who}
                onChange={(value) => {
                  setWho(value);
                  setNext(null);
                }}
                options={[
                  { value: ANYONE, label: "Anyone available" },
                  ...performers.map(({ id, name }) => ({ value: id, label: name })),
                ]}
              />
            )}
          </FormField>
        )}

        <TimePicker
          key={round}
          endpoint={`${managePath(token)}/availability`}
          query={person ? { staff: person.id } : {}}
          timeZone={timeZone}
          today={todayIn(timeZone, now)}
          maxAdvanceDays={salon.maxAdvanceDays}
          value={next}
          onChange={setNext}
          // The page finds out why, and sends them where it says so.
          onGone={() => router.refresh()}
          startOn={date(startsAt)}
          emptyText={person ? `Nothing free with ${person.name}` : "Nothing free"}
        >
          {(chosen) => (
            <>
              <p role="status" className="text-sm text-pretty text-muted-foreground empty:hidden">
                {chosen && unchanged(chosen)
                  ? "That's the time you have now."
                  : !autoConfirm &&
                    `${salon.name} confirms the new time itself. It's held for you until they answer.`}
              </p>
              <StepActions
                summary={
                  chosen && (
                    <>
                      <p className="font-medium">{formatDay(date(chosen))}</p>
                      <p className="text-muted-foreground">{formatTime(chosen, timeZone)}</p>
                    </>
                  )
                }
              >
                <Button
                  size="touch"
                  disabled={!chosen || unchanged(chosen) || pending}
                  onClick={() => chosen && move(chosen)}
                >
                  {pending ? "Moving…" : "Move appointment"}
                </Button>
              </StepActions>
            </>
          )}
        </TimePicker>
      </div>

      <aside className="max-md:hidden">
        <AppointmentCard
          salonName={salon.name}
          filling
          className="sticky top-12"
          lines={[
            { label: "For", value: service.name },
            {
              label: "With",
              value: person?.name ?? (performers.length > 1 ? "Anyone available" : performers[0]?.name),
            },
            { label: "On", value: next && day(next) },
            { label: "At", value: next && formatTime(next, timeZone) },
          ]}
        >
          <CardTotals
            duration={formatDuration((Date.parse(endsAt) - Date.parse(startsAt)) / MINUTE_MS)}
            price={formatMoney(price)}
          />
        </AppointmentCard>
      </aside>
    </div>
  );
}
