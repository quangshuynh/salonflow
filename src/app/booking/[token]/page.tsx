import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BookingFrame } from "@/components/booking/booking-frame";
import { ManageBooking } from "@/components/booking/manage-booking";
import { appointmentHref } from "@/features/appointments/calendar";
import { getBooking, getDemoAppointmentId } from "@/features/booking/queries";
import { bookingSummary, type BookingNews } from "@/features/booking/summary";
import { emailReachesCustomers } from "@/features/notifications/provider";
import { getNow } from "@/features/settings/queries";
import type { SearchParams } from "@/lib/search-params";

type Props = {
  params: Promise<{ token: string }>;
  searchParams: Promise<SearchParams>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const booking = await getBooking((await params).token);
  return {
    title: {
      absolute: booking ? `Your appointment at ${booking.salon.name}` : "Appointment not found",
    },
  };
}

export default async function BookingPage({ params, searchParams }: Props) {
  const [{ token }, { booked, moved }] = await Promise.all([params, searchParams]);
  const [booking, now, demoId] = await Promise.all([
    getBooking(token),
    getNow(),
    getDemoAppointmentId(token),
  ]);
  if (!booking) notFound();

  let news: BookingNews = null;
  if (moved) news = "moved";
  else if (booked) news = booked === "earlier" ? "earlier" : "booked";
  return (
    <BookingFrame
      brand={booking.salon.brandColor}
      demo={
        demoId === null
          ? null
          : {
              href: appointmentHref(demoId),
              label: "See it in the salon's calendar",
            }
      }
    >
      <ManageBooking
        token={token}
        booking={booking}
        summary={bookingSummary(booking, { now, news, emailed: emailReachesCustomers() })}
        news={news}
      />
    </BookingFrame>
  );
}
