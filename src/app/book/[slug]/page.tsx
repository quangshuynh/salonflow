import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";

import { BookingFlow } from "@/components/booking/booking-flow";
import { BookingFrame } from "@/components/booking/booking-frame";
import { ContactLinks } from "@/components/booking/contact-links";
import { openingToday } from "@/features/booking/opening";
import { bookingPath } from "@/features/booking/paths";
import { getSalonPage } from "@/features/booking/queries";
import { getNow } from "@/features/settings/queries";
import { getSupabaseEnv } from "@/lib/db/env";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const salon = await getSalonPage((await params).slug);
  if (!salon) return { title: { absolute: "No booking page here" }, robots: { index: false } };

  const title = `Book at ${salon.name}`;
  const description = salon.about ?? `See prices and free times at ${salon.name}, and book online.`;
  const listed = Boolean(getSupabaseEnv()) && salon.acceptingBookings;
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: bookingPath(salon.slug) },
    openGraph: { type: "website", siteName: salon.name, title, description },
    twitter: { card: "summary", title, description },
    // A made-up salon, or one that only its own team can see, isn't for
    // search engines.
    robots: listed ? undefined : { index: false },
  };
}

export default async function BookPage({ params }: Props) {
  const { slug } = await params;
  const [salon, now] = await Promise.all([getSalonPage(slug), getNow()]);
  if (!salon) notFound();
  if (slug !== salon.slug) permanentRedirect(bookingPath(salon.slug));

  return (
    <BookingFrame
      brand={salon.brandColor}
      demo={getSupabaseEnv() ? null : { href: "/dashboard", label: "See the salon's side" }}
    >
      <noscript>
        <p className="mb-6 rounded-lg border px-4 py-3">
          Booking online needs JavaScript. You can contact {salon.name} instead:{" "}
          <ContactLinks phone={salon.phone} email={salon.email} />
        </p>
      </noscript>
      <BookingFlow salon={salon} opening={openingToday({ ...salon, now })} now={now} />
    </BookingFrame>
  );
}
