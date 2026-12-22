"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus } from "lucide-react";
import Link from "next/link";

import { AppointmentCard, CardTotals } from "@/components/booking/appointment-card";
import { mapHref, telHref } from "@/components/booking/contact-links";
import { textLink } from "@/components/booking/text-link";
import { ZoneNote } from "@/components/booking/zone-note";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { CopyLink } from "@/components/shared/copy-link";
import { Button } from "@/components/ui/button";
import { cancelBooking } from "@/features/booking/actions";
import { clearDraft } from "@/features/booking/draft";
import { settle, UNANSWERED } from "@/features/booking/errors";
import { bookingPath, managePath } from "@/features/booking/paths";
import { selectionQuery } from "@/features/booking/selection";
import type { BookingSummary } from "@/features/booking/summary";
import type { Booking } from "@/features/booking/types";
import { formatDay, formatDuration, formatMoney, formatTime } from "@/lib/format";
import { MINUTE_MS, toZoned } from "@/lib/time";
import { cn } from "@/lib/utils";

/** A booking as the person who made it finds it, and what they can do with it. */
export function ManageBooking({
  token,
  booking,
  summary,
  justBooked,
}: {
  token: string;
  booking: Booking;
  summary: BookingSummary;
  justBooked: boolean;
}) {
  const router = useRouter();
  const [cancelling, setCancelling] = useState(false);
  const { salon, service, staff, startsAt, endsAt, price } = booking;
  const { title, text, terms, upcoming, canMove, canCancel, canRebook } = summary;

  // It's booked, so nothing of it needs keeping on a device that may be shared.
  useEffect(() => {
    if (justBooked) clearDraft(salon.slug);
  }, [justBooked, salon.slug]);

  // What it says has changed, whatever caused that; read it out from the top.
  const heading = useRef<HTMLHeadingElement>(null);
  const said = useRef(title);
  useEffect(() => {
    if (said.current === title) return;
    said.current = title;
    heading.current?.focus();
  }, [title]);

  async function cancel() {
    const result = await settle(cancelBooking(token), UNANSWERED.change);
    if (!result.ok && result.reason === "failed") return { error: result.message };
    // Cancelled, or no longer possible: either way the page can say so.
    router.replace(managePath(token), { scroll: false });
    router.refresh();
    return result.ok ? {} : { error: result.message };
  }

  const starts = toZoned(Date.parse(startsAt), salon.timeZone);
  return (
    <div className="mx-auto max-w-md">
      <p className="mb-6 border-b pb-4 text-lg font-semibold">
        {salon.acceptingBookings ? (
          <a href={bookingPath(salon.slug)} className={textLink}>
            {salon.name}
          </a>
        ) : (
          salon.name
        )}
      </p>
      <h1
        ref={heading}
        tabIndex={-1}
        className="text-3xl font-semibold tracking-tight text-balance outline-none"
      >
        {title}
      </h1>
      <p className="mt-2 text-pretty text-muted-foreground">{text}</p>

      <AppointmentCard
        salonName={salon.name}
        className="mt-6"
        lines={[
          { label: "For", value: service.name },
          { label: "With", value: staff.name },
          { label: "On", value: formatDay(starts.date, "full") },
          { label: "At", value: formatTime(startsAt, salon.timeZone) },
        ]}
      >
        <CardTotals
          duration={formatDuration((Date.parse(endsAt) - Date.parse(startsAt)) / MINUTE_MS)}
          price={formatMoney(price)}
        />
        {(salon.address || salon.phone || salon.email) && (
          <div className="mt-4 flex flex-col items-start gap-1.5 border-t pt-4 text-sm">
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
          <Button
            size="touch"
            nativeButton={false}
            render={<a href={`${managePath(token)}/calendar`} download />}
          >
            <CalendarPlus data-icon="inline-start" />
            Add to calendar
          </Button>
        )}
        {canMove && (
          <Button
            size="touch"
            variant="outline"
            nativeButton={false}
            render={<Link href={`${managePath(token)}/reschedule`} />}
          >
            Change time
          </Button>
        )}
        {canCancel && (
          <Button size="touch" variant="outline" onClick={() => setCancelling(true)}>
            Cancel appointment
          </Button>
        )}
        {canRebook && (
          <Button
            size="touch"
            nativeButton={false}
            render={<a href={`${bookingPath(salon.slug)}?${rebookQuery(service.id)}`} />}
          >
            Book another time
          </Button>
        )}
      </div>
      {terms && <p className="mt-4 text-sm text-pretty text-muted-foreground">{terms}</p>}

      {upcoming && (
        <section aria-labelledby="keep" className="mt-8 border-t pt-6">
          <h2 id="keep" className="font-medium">
            Keep this page&apos;s link
          </h2>
          <p className="mt-1 mb-3 text-sm text-pretty text-muted-foreground">
            It&apos;s the only way back here to change or cancel, and nobody will send it to you.
            Anyone who has it can do the same.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <CopyLink path={managePath(token)} size="touch" />
          </div>
        </section>
      )}

      <ConfirmDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title="Cancel this appointment?"
        description={`${service.name} on ${formatDay(starts.date, "long")} at ${formatTime(startsAt, salon.timeZone)}. Somebody else can take the time as soon as you cancel.`}
        confirmLabel="Cancel appointment"
        dismissLabel="Keep it"
        onConfirm={cancel}
      />
    </div>
  );
}

/** Starts a new booking for the same thing, at the question of who. */
function rebookQuery(serviceId: string): string {
  return selectionQuery({ service: { id: serviceId }, staff: undefined, startsAt: null }, "staff");
}
