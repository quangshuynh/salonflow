"use client";

import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft } from "lucide-react";

import {
  AppointmentCard,
  CardTotals,
  type CardLine,
} from "@/components/booking/appointment-card";
import { DetailsStep } from "@/components/booking/details-step";
import { ContactLinks } from "@/components/booking/contact-links";
import { SalonHeader } from "@/components/booking/salon-header";
import { ServiceStep } from "@/components/booking/service-step";
import { StaffStep } from "@/components/booking/staff-step";
import { StepActions } from "@/components/booking/step-actions";
import { quietButton, textLink } from "@/components/booking/text-link";
import { TimePicker } from "@/components/booking/time-picker";
import { ZoneNote } from "@/components/booking/zone-note";
import { FormError } from "@/components/shared/form-error";
import { KeepFresh } from "@/components/shared/keep-fresh";
import { Button, ButtonLink } from "@/components/ui/button";
import { createBooking } from "@/features/booking/actions";
import {
  forgetBooked,
  getBooked,
  getDraft,
  onDraftChange,
  saveContact,
} from "@/features/booking/draft";
import {
  BOOKING_REFUSALS,
  settle,
  UNANSWERED,
  type BookingResult,
} from "@/features/booking/errors";
import type { openingToday } from "@/features/booking/opening";
import { bookingPath, managePath } from "@/features/booking/paths";
import {
  performersOf,
  readSelection,
  selectionQuery,
  stepsFor,
  type BookingStep,
  type Selection,
} from "@/features/booking/selection";
import type { BookableService, SalonPage } from "@/features/booking/types";
import { formatDay, formatDuration, formatMoney, formatTime, formatWait } from "@/lib/format";
import { MINUTE_MS, todayIn, toZoned, type LocalDate } from "@/lib/time";
import { bookingContactSchema } from "@/lib/validations/booking";

const TITLES: Record<BookingStep, string> = {
  service: "What would you like done?",
  staff: "Who would you like to see?",
  time: "When suits you?",
  details: "Your details",
  review: "Check your appointment",
};

/** For a page that is left open, where today and the menu don't stand still. */
const LOOK_AGAIN_MS = 15 * MINUTE_MS;

type Problem = Extract<BookingResult, { ok: false }>;

export function BookingFlow({
  salon,
  opening,
  now,
}: {
  salon: SalonPage;
  opening: ReturnType<typeof openingToday>;
  now: number;
}) {
  const router = useRouter();
  const selection = readSelection(useSearchParams(), salon, now);
  const { service, staff, performers, startsAt } = selection;
  const [problem, setProblem] = useState<Problem | null>(null);
  /** The day of a time that went to somebody else, to look for another on. */
  const [lostDay, setLostDay] = useState<LocalDate>();
  const [pending, startTransition] = useTransition();

  // Kept in this browser tab, so the server never knows it.
  const draft = useSyncExternalStore(
    onDraftChange,
    () => getDraft(salon.slug),
    () => null
  );
  const booked = useSyncExternalStore(
    onDraftChange,
    () => getBooked(salon.slug),
    () => null
  );
  const contact = draft && bookingContactSchema.safeParse(draft.contact).data;
  const step = selection.step === "review" && draft && !contact ? "details" : selection.step;

  const steps = stepsFor(performers);
  const position = steps.indexOf(step);
  const path = bookingPath(salon.slug);

  function hrefFor(to: BookingStep, change: Partial<Selection> = {}): string {
    const query = selectionQuery({ service, staff, startsAt, ...change }, to);
    return query ? `${path}?${query}` : path;
  }

  /** Who to see, or straight on to when if there's only one person to see. */
  const stepAfter = (chosen: BookableService) => stepsFor(performersOf(salon, chosen.id))[1];

  /** Each step is a place in the browser's history, so Back does what it says. */
  function go(to: BookingStep, change?: Partial<Selection>) {
    setProblem(null);
    window.history.pushState(null, "", hrefFor(to, change));
  }

  /** Changes where they are, rather than taking them somewhere new. */
  function stay(at: BookingStep, change?: Partial<Selection>) {
    window.history.replaceState(null, "", hrefFor(at, change));
  }

  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    // The control that was used is gone; carry on from the new question.
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [step]);

  function book() {
    if (!service || !startsAt || staff === undefined || !draft || !contact) return;
    setProblem(null);
    startTransition(async () => {
      const result = await settle(
        createBooking({
          token: draft.token,
          slug: salon.slug,
          serviceId: service.id,
          staffId: staff?.id ?? null,
          startsAt,
          price: service.price,
          contact,
        }),
        UNANSWERED.book
      );
      if (result.ok) {
        // Still pending until the next page is there.
        const news = result.earlier ? "earlier" : "1";
        startTransition(() => router.replace(`${managePath(draft.token)}?booked=${news}`));
        return;
      }
      // Back shouldn't lead to a review of a time that's gone.
      if (result.reason === "slot_unavailable") {
        setLostDay(toZoned(Date.parse(startsAt), salon.timeZone).date);
        stay("time", { startsAt: null });
      }
      // The menu, or the salon's mind, has changed since this page loaded.
      if (
        result.reason === "price_changed" ||
        result.reason === "service_unavailable" ||
        result.reason === "booking_closed"
      ) {
        router.refresh();
      }
      setProblem(result);
    });
  }

  // Customers don't get this far; the salon's own team sees a preview.
  if (!salon.acceptingBookings) {
    return (
      <>
        <SalonHeader salon={salon} opening={opening} compact={false} />
        <div className="max-w-xl rounded-xl border px-5 py-6">
          <h2 className="font-medium">Online booking is off</h2>
          <p className="mt-1 text-pretty text-muted-foreground">
            Only you and your team can see this page. Everyone else is told that there&apos;s no
            booking page here, until you turn it on in{" "}
            <a href="/settings" className={textLink}>
              Settings
            </a>
            .
          </p>
        </div>
      </>
    );
  }

  if (booked) {
    return (
      <>
        <SalonHeader salon={salon} opening={opening} compact />
        <JustBooked
          title={salon.autoConfirm ? "Your appointment is booked" : "Your request is sent"}
          href={managePath(booked)}
          onAnother={() => {
            forgetBooked(salon.slug);
            go("service", { service: null, staff: undefined, startsAt: null });
          }}
        />
      </>
    );
  }

  const zoned = startsAt ? toZoned(Date.parse(startsAt), salon.timeZone) : null;
  const who =
    staff === undefined
      ? null
      : (staff?.name ?? (performers.length === 1 ? performers[0].name : "Anyone available"));
  const lines: CardLine[] = [
    {
      label: "For",
      value: service?.name ?? null,
      change: { what: "service", onClick: () => go("service") },
    },
    {
      label: "With",
      value: who,
      change:
        performers.length > 1
          ? { what: "who you see", onClick: () => go("staff") }
          : undefined,
    },
    {
      label: "On",
      value: zoned && formatDay(zoned.date, "long"),
      change: { what: "day", onClick: () => go("time") },
    },
    {
      label: "At",
      value: startsAt && formatTime(startsAt, salon.timeZone),
      change: { what: "time", onClick: () => go("time") },
    },
  ];
  const totals = service && (
    <CardTotals duration={formatDuration(service.durationMin)} price={formatMoney(service.price)} />
  );
  const summary = service && (
    <>
      <p className="line-clamp-2 font-medium text-pretty">{service.name}</p>
      <p className="text-pretty text-muted-foreground">
        {startsAt && zoned
          ? `${formatDay(zoned.date)} at ${formatTime(startsAt, salon.timeZone)}`
          : `${formatDuration(service.durationMin)}, ${formatMoney(service.price)}`}
      </p>
    </>
  );

  return (
    <div className="grid gap-x-10 md:grid-cols-[minmax(0,1fr)_17rem] lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-x-16">
      <KeepFresh everyMs={LOOK_AGAIN_MS} />
      <div className="max-w-xl min-w-0">
        <SalonHeader salon={salon} opening={opening} compact={position > 0} />

        <div className="mb-5">
          {position > 0 && (
            <div className="mb-3 flex items-center justify-between text-sm">
              <button
                type="button"
                onClick={() => go(steps[position - 1])}
                className="-ml-1 flex min-h-8 items-center gap-1 rounded-sm pr-1 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <ChevronLeft className="size-4" aria-hidden />
                Back
              </button>
              <span className="text-muted-foreground" aria-hidden>
                Step {position + 1} of {steps.length}
              </span>
            </div>
          )}
          <h2
            ref={heading}
            tabIndex={-1}
            className="text-2xl font-semibold tracking-tight text-balance outline-none"
          >
            {TITLES[step]}
            <span className="sr-only">
              , step {position + 1} of {steps.length}
            </span>
          </h2>
        </div>

        <FormError error={problem} className="mb-5">
          {problem?.reason === "too_many_bookings" && (
            <ContactLinks phone={salon.phone} email={salon.email} />
          )}
        </FormError>

        {step === "service" && (
          <ServiceStep
            salon={salon}
            chosen={service}
            hrefFor={(chosen) => hrefFor(stepAfter(chosen), { service: chosen, startsAt: null })}
            onChoose={(chosen) => {
              // How long it takes decides which times fit, so a time only
              // survives choosing the same service again.
              const same = chosen.id === service?.id;
              go(stepAfter(chosen), { service: chosen, startsAt: same ? startsAt : null });
            }}
          />
        )}

        {step === "staff" && (
          <StaffStep
            performers={performers}
            chosen={staff}
            onChoose={(chosen) => {
              const same = staff !== undefined && chosen?.id === staff?.id;
              go("time", { staff: chosen, startsAt: same ? startsAt : null });
            }}
          />
        )}

        {step === "time" && service && (
          <TimePicker
            endpoint={`${path}/availability`}
            query={{ service: service.id, ...(staff ? { staff: staff.id } : {}) }}
            timeZone={salon.timeZone}
            today={todayIn(salon.timeZone, now)}
            maxAdvanceDays={salon.maxAdvanceDays}
            value={startsAt}
            startOn={lostDay}
            // Trying out times isn't a step, so Back doesn't replay them.
            onChange={(next) => stay("time", { startsAt: next })}
            onGone={() => {
              // The page's own answer drops it from the menu, or says that
              // nothing here can be booked any more.
              const reason = "service_unavailable";
              setProblem({ ok: false, reason, message: BOOKING_REFUSALS[reason] });
              router.refresh();
            }}
            emptyText={staff ? `Nothing free with ${staff.name}` : "Nothing free"}
          >
            {(chosen) => (
              <StepActions summary={summary}>
                <Button
                  size="touch"
                  disabled={!chosen}
                  onClick={() => go(contact ? "review" : "details")}
                >
                  Continue
                </Button>
              </StepActions>
            )}
          </TimePicker>
        )}

        {step === "details" && draft && (
          <DetailsStep
            salonName={salon.name}
            contact={draft.contact}
            summary={summary}
            onType={(typed) => saveContact(salon.slug, typed)}
            onDone={(typed) => {
              saveContact(salon.slug, typed);
              go("review");
            }}
          />
        )}

        {step === "review" && service && startsAt && contact && (
          <div className="flex flex-col gap-6">
            {/* Where there's room, the card is alongside already. */}
            <AppointmentCard salonName={salon.name} lines={lines} className="md:hidden">
              {totals}
            </AppointmentCard>
            <section aria-labelledby="contact">
              <div className="flex items-baseline justify-between gap-4">
                <h3 id="contact" className="font-medium">
                  Booked by
                </h3>
                <button
                  type="button"
                  onClick={() => go("details")}
                  className={quietButton}
                >
                  Change<span className="sr-only"> your details</span>
                </button>
              </div>
              <p className="break-words">{contact.name}</p>
              <p className="break-all text-muted-foreground">{contact.email}</p>
              <p className="text-muted-foreground">{contact.phone}</p>
              {contact.note && (
                <p className="mt-2 break-words whitespace-pre-line text-muted-foreground">
                  {contact.note}
                </p>
              )}
            </section>
            <Terms salon={salon} startsAt={startsAt} />
            <StepActions>
              <Button size="touch" disabled={pending} onClick={book}>
                {salon.autoConfirm
                  ? pending
                    ? "Booking…"
                    : "Book appointment"
                  : pending
                    ? "Sending…"
                    : "Request appointment"}
              </Button>
            </StepActions>
          </div>
        )}
      </div>

      <aside className="max-md:hidden">
        <AppointmentCard salonName={salon.name} lines={lines} filling className="sticky top-12">
          {totals}
        </AppointmentCard>
      </aside>
    </div>
  );
}

/** For whoever goes back to the form, wondering whether it worked. */
function JustBooked({
  title,
  href,
  onAnother,
}: {
  title: string;
  href: string;
  onAnother: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <div className="max-w-xl">
      <h2
        ref={heading}
        tabIndex={-1}
        className="text-2xl font-semibold tracking-tight text-balance outline-none"
      >
        {title}
      </h2>
      <p className="mt-2 text-pretty text-muted-foreground">
        It has a page of its own, where you can check, move or cancel it.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <ButtonLink href={href} size="touch">
          See your appointment
        </ButtonLink>
        <Button size="touch" variant="outline" onClick={onAnother}>
          Book another
        </Button>
      </div>
    </div>
  );
}

/** What they are agreeing to, before they agree to it. */
function Terms({ salon, startsAt }: { salon: SalonPage; startsAt: string }) {
  const { name, autoConfirm, changeNoticeMin } = salon;
  return (
    <div className="flex flex-col gap-1.5 text-sm text-pretty text-muted-foreground">
      {!autoConfirm && (
        <p>{name} confirms each request itself. The time is held for you until they answer.</p>
      )}
      <p>
        {changeNoticeMin > 0
          ? `You can move or cancel it online until ${formatWait(changeNoticeMin)} before. After that, contact the salon.`
          : "You can move or cancel it online until it starts."}
      </p>
      <p>You pay at the salon.</p>
      <ZoneNote timeZone={salon.timeZone} at={startsAt} />
    </div>
  );
}
