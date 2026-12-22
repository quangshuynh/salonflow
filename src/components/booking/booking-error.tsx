"use client";

import { useEffect } from "react";

import { BookingMessage } from "@/components/booking/booking-frame";
import type { BoundaryProps } from "@/components/shared/load-error";
import { Button } from "@/components/ui/button";

/** For when a public page can't reach the salon's data. */
export function BookingError({ error, unstable_retry }: BoundaryProps) {
  useEffect(() => console.error(error), [error]);
  return (
    <BookingMessage title="This page didn't load">
      <div role="alert">
        <p>
          We couldn&apos;t reach the salon&apos;s calendar. Nothing has been booked, moved or
          cancelled by this. Try again in a moment.
        </p>
        {error.digest && <p className="mt-2 text-sm">Reference for support: {error.digest}</p>}
      </div>
      <Button size="touch" onClick={unstable_retry}>
        Try again
      </Button>
    </BookingMessage>
  );
}
