"use client";

import { useEffect } from "react";
import type { ErrorInfo } from "next/error";

import { BookingMessage } from "@/components/booking/booking-frame";
import { Reference } from "@/components/shared/load-error";
import { Button } from "@/components/ui/button";

/** For when a public page can't reach the salon's data. */
export function BookingError({ error, retry }: ErrorInfo) {
  useEffect(() => console.error(error), [error]);
  return (
    <BookingMessage title="This page didn't load">
      <div role="alert">
        <p>
          We couldn&apos;t reach the salon&apos;s calendar. Nothing has been booked, moved or
          cancelled by this. Try again in a moment.
        </p>
        <Reference error={error} className="mt-2 text-sm" />
      </div>
      <Button size="touch" onClick={retry}>
        Try again
      </Button>
    </BookingMessage>
  );
}
