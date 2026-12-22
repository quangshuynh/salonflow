import type { Booking } from "@/features/booking/types";
import { writeEmail } from "@/features/notifications/email";
import type { NotificationKind } from "@/features/notifications/types";
import type { BusinessSettings } from "@/features/settings/types";
import { addDays, MINUTE_MS, todayIn, zonedToInstant } from "@/lib/time";

export type SampleEmail = { kind: NotificationKind; subject: string; html: string };

/** What the made-up visit is for. */
type Visit = { service: string; staff: string; price: number };

/**
 * The messages this salon's customers would get, about a made-up visit next
 * week. Written by the same code that writes the real ones.
 */
export function sampleEmails({
  settings,
  about,
  now,
}: {
  settings: BusinessSettings;
  /** Null while the salon has nothing on its menu. */
  about: Visit | null;
  now: number;
}): SampleEmail[] {
  const { service, staff, price } = about ?? { service: "Haircut", staff: "Alex Reed", price: 50 };
  const { timeZone } = settings;
  const startsAt = zonedToInstant(addDays(todayIn(timeZone, now), 7), 14 * 60, timeZone);
  const deadline = startsAt - settings.bookingChangeNoticeMin * MINUTE_MS;

  const kinds: NotificationKind[] = [
    ...(settings.bookingAutoConfirm
      ? (["booked"] as const)
      : (["requested", "confirmed", "declined"] as const)),
    "changed",
    "cancelled",
    ...(settings.reminderLeadMin === null ? [] : (["reminder"] as const)),
  ];
  return kinds.map((kind) => {
    const status = STATUS[kind];
    const readAt = kind === "reminder" ? startsAt - settings.reminderLeadMin! * MINUTE_MS : now;
    const booking: Booking = {
      status,
      startsAt: new Date(startsAt).toISOString(),
      endsAt: new Date(startsAt + 60 * MINUTE_MS).toISOString(),
      price,
      contactName: "Jamie Rivera",
      service: { id: "", name: service },
      staff: { id: "", name: staff },
      staffRequested: true,
      changeDeadline: new Date(deadline).toISOString(),
      canChange: status === "pending" || (status === "confirmed" && readAt <= deadline),
      cancellation: kind === "declined" ? "declined" : kind === "cancelled" ? "salon" : null,
      salon: {
        slug: settings.slug ?? "",
        name: settings.name,
        brandColor: settings.brandColor,
        email: settings.email || null,
        phone: settings.phone || null,
        address: settings.address || null,
        timeZone,
        acceptingBookings: true,
        changeNoticeMin: settings.bookingChangeNoticeMin,
        maxAdvanceDays: settings.bookingMaxAdvanceDays,
      },
    };
    const { subject, html } = writeEmail({
      kind,
      booking,
      token: "example",
      siteUrl: "https://salonflow.example",
    });
    return { kind, subject, html };
  });
}

const STATUS: Record<NotificationKind, Booking["status"]> = {
  requested: "pending",
  booked: "confirmed",
  confirmed: "confirmed",
  declined: "cancelled",
  cancelled: "cancelled",
  changed: "confirmed",
  reminder: "confirmed",
};
