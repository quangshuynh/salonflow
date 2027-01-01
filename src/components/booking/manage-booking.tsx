"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus } from "lucide-react";

import { AppointmentCard, CardTotals } from "@/components/booking/appointment-card";
import { mapHref } from "@/components/booking/contact-links";
import { textLink } from "@/components/booking/text-link";
import { ZoneNote } from "@/components/booking/zone-note";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { CopyLink } from "@/components/shared/copy-link";
import { KeepFresh, useSafeRefresh } from "@/components/shared/keep-fresh";
import { Button, ButtonLink, buttonVariants } from "@/components/ui/button";
import { cancelBooking } from "@/features/booking/actions";
import { finishDraft } from "@/features/booking/draft";
import { settle, UNANSWERED } from "@/features/booking/errors";
import { bookingPath, managePath } from "@/features/booking/paths";
import { selectionQuery } from "@/features/booking/selection";
import type { BookingNews, BookingSummary } from "@/features/booking/summary";
import type { Booking } from "@/features/booking/types";
import { formatDay, formatDuration, formatMoney, formatTime, telHref } from "@/lib/format";
import { MINUTE_MS, toZoned } from "@/lib/time";
import { cn } from "@/lib/utils";

/** A booking as the person who made it finds it, and what they can do with it. */
export function ManageBooking({
  token,
  booking,
  summary,
  news,
}: {
  token: string;
  booking: Booking;
  summary: BookingSummary;
  news: BookingNews;
}) {
  const router = useRouter();
  const refreshIfUp = useSafeRefresh();
  const [cancelling, setCancelling] = useState(false);
  const [updating, startUpdate] = useTransition();
  const { salon, service, staff, startsAt, endsAt, price } = booking;
  const { title, text, terms, aboutLink, upcoming, canMove, canCancel, canRebook } = summary;
  const cancelled = booking.status === "cancelled";

  useEffect(() => {
    if (news === "booked" || news === "earlier") finishDraft(salon.slug, token);
    // The page they started from is kept for the Back button, with the time
    // it had then. A refresh throws all of those away.
    if (news === "moved") router.refresh();
  }, [news, router, salon.slug, token]);

  // Whoever did something finds what came of it at the top, and carries on
  // from there. What changes by itself is only announced, so that it doesn't
  // take them away from what they are doing.
  const heading = useRef<HTMLHeadingElement>(null);
  const said = useRef(news ? null : title);
  const theirDoing = useRef(news !== null);
  useEffect(() => {
    if (said.current === title) return;
    said.current = title;
    if (theirDoing.current) heading.current?.focus();
    theirDoing.current = false;
  }, [title]);

  async function cancel() {
    theirDoing.current = true;
    const result = await settle(cancelBooking(token), UNANSWERED.change);
    if (!result.ok && result.reason === "failed") {
      // It may have gone through all the same. If so, the page can tell.
      void refreshIfUp();
      return { error: result.message };
    }
    // Cancelled, or no longer possible: either way the page can say so. Only a
    // refresh: with a replace beside it, a production build does neither.
    startUpdate(() => router.refresh());
    return result.ok ? {} : { error: result.message };
  }

  const starts = toZoned(Date.parse(startsAt), salon.timeZone);
  return (
    <div
      aria-busy={updating}
      className={cn("mx-auto max-w-lg transition-opacity", updating && "opacity-60")}
    >
      {upcoming && <KeepFresh />}
      <p className="mb-6 border-b pb-4 text-lg font-semibold">
        {salon.acceptingBookings ? (
          <a href={bookingPath(salon.slug)} className={textLink}>
            {salon.name}
          </a>
        ) : (
          salon.name
        )}
      </p>
      <div aria-live="polite">
        <h1
          ref={heading}
          tabIndex={-1}
          className="text-3xl font-semibold tracking-tight text-balance outline-none"
        >
          {title}
        </h1>
        <p className="mt-2 text-pretty text-muted-foreground">{text}</p>
      </div>

      <AppointmentCard
        salonName={salon.name}
        cancelled={cancelled}
        className="mt-6"
        lines={[
          { label: "For", value: service.name },
          { label: "With", value: staff.name },
          { label: "On", value: formatDay(starts.date, "full") },
          { label: "At", value: formatTime(startsAt, salon.timeZone) },
        ]}
      >
        {!cancelled && (
          <CardTotals
            duration={formatDuration((Date.parse(endsAt) - Date.parse(startsAt)) / MINUTE_MS)}
            price={formatMoney(price)}
          />
        )}
        {(salon.address || salon.phone || salon.email) && (
          <div className="flex flex-col items-start gap-1.5 text-sm not-first:mt-4 not-first:border-t not-first:pt-4">
            {salon.address && (
              <a
                href={mapHref(salon.address)}
                target="_blank"
                rel="noreferrer"
                className={textLink}
              >
                {salon.address}
                <span className="sr-only"> (opens a map in a new tab)</span>
              </a>
            )}
            {salon.phone && (
              <a href={telHref(salon.phone)} className={textLink}>
                {salon.phone}
              </a>
            )}
            {salon.email && (
              <a href={`mailto:${salon.email}`} className={cn(textLink, "break-all")}>
                {salon.email}
              </a>
            )}
          </div>
        )}
      </AppointmentCard>
      {upcoming && (
        <ZoneNote
          timeZone={salon.timeZone}
          at={startsAt}
          className="mt-4 text-sm text-muted-foreground"
        />
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        {upcoming && booking.status === "confirmed" && (
          <a
            href={`${managePath(token)}/calendar`}
            download
            className={buttonVariants({ size: "touch" })}
          >
            <CalendarPlus data-icon="inline-start" />
            Add to calendar
          </a>
        )}
        {canMove && (
          <ButtonLink
            href={`${managePath(token)}/reschedule`}
            size="touch"
            variant="outline"
          >
            Change time
          </ButtonLink>
        )}
        {canCancel && (
          <Button size="touch" variant="outline" onClick={() => setCancelling(true)}>
            Cancel appointment
          </Button>
        )}
        {canRebook && (
          <a
            href={`${bookingPath(salon.slug)}?${rebookQuery(service.id)}`}
            className={buttonVariants({ size: "touch" })}
          >
            Book another time
          </a>
        )}
      </div>
      {terms && <p className="mt-4 text-sm text-pretty text-muted-foreground">{terms}</p>}

      {aboutLink && (
        <section aria-labelledby="keep" className="mt-8 border-t pt-6">
          <h2 id="keep" className="font-medium">
            Keep this page&apos;s link
          </h2>
          <p className="mt-1 mb-3 text-sm text-pretty text-muted-foreground">{aboutLink}</p>
          <div className="flex flex-wrap items-center gap-3">
            <CopyLink path={managePath(token)} size="touch" />
          </div>
        </section>
      )}

      <ConfirmDialog
        open={cancelling && canCancel}
        onOpenChange={setCancelling}
        focusAfter={heading}
        title="Cancel this appointment?"
        description={`${service.name} on ${formatDay(starts.date, "long")} at ${formatTime(startsAt, salon.timeZone)}. Somebody else can take the time as soon as you cancel.`}
        confirmLabel="Cancel appointment"
        dismissLabel="Keep it"
        size="touch"
        onConfirm={cancel}
      />
    </div>
  );
}

/** Starts a new booking for the same thing, at the question of who. */
function rebookQuery(serviceId: string): string {
  return selectionQuery({ service: { id: serviceId }, staff: undefined, startsAt: null }, "staff");
}
