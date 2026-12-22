import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { BookingFrame } from "@/components/booking/booking-frame";
import { RescheduleForm } from "@/components/booking/reschedule-form";
import { appointmentHref } from "@/features/appointments/calendar";
import { managePath } from "@/features/booking/paths";
import { getBooking, getDemoAppointmentId, getSalonPage } from "@/features/booking/queries";
import { performersOf } from "@/features/booking/selection";
import { bookingSummary } from "@/features/booking/summary";
import { getNow } from "@/features/settings/queries";

export const metadata: Metadata = { title: { absolute: "Change your appointment" } };

export default async function ReschedulePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const [booking, now, demoId] = await Promise.all([
    getBooking(token),
    getNow(),
    getDemoAppointmentId(token),
  ]);
  if (!booking) notFound();

  // Its own page explains why it can't be moved.
  const salon = await getSalonPage(booking.salon.slug);
  if (!salon || !bookingSummary(booking, { now, news: null }).canMove) redirect(managePath(token));

  return (
    <BookingFrame
      brand={salon.brandColor}
      demo={
        demoId === null
          ? null
          : { href: appointmentHref(demoId), label: "See it in the salon's calendar" }
      }
    >
      <RescheduleForm
        token={token}
        booking={booking}
        performers={performersOf(salon, booking.service.id)}
        autoConfirm={salon.autoConfirm}
        now={now}
      />
    </BookingFrame>
  );
}
