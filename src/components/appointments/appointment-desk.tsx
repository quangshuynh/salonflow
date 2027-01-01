"use client";

import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { CalendarPlus } from "lucide-react";

import { AppointmentSheet } from "@/components/appointments/appointment-sheet";
import {
  NewAppointmentDialog,
  type Booked,
  type BookingPrefill,
} from "@/components/appointments/new-appointment-dialog";
import { useNow, useTimeZone } from "@/components/shared/salon-clock";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { APPOINTMENT_PARAM } from "@/features/appointments/calendar";
import type { BookingOptions } from "@/features/appointments/options";
import { formatClock, formatDay } from "@/lib/format";
import { clockToMinutes, todayIn } from "@/lib/time";
import type { AppointmentWithRelations } from "@/types";

type Desk = {
  /** Shows one appointment: what it is, what can be done, what happened. */
  view: (appointment: AppointmentWithRelations) => void;
  /** Opens the booking form, with whatever is already known filled in. */
  book: (prefill?: BookingPrefill) => void;
};

const DeskContext = createContext<Desk | null>(null);

export function useAppointmentDesk(): Desk {
  const desk = useContext(DeskContext);
  if (!desk) throw new Error("useAppointmentDesk needs an AppointmentDesk");
  return desk;
}

type Viewing = { id: string; known: AppointmentWithRelations | null };

/**
 * One booking form and one appointment panel for the whole dashboard, so
 * that every page opens the same thing and none has to carry its own.
 */
export function AppointmentDesk({
  options,
  children,
}: {
  options: BookingOptions;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const linked = useSearchParams().get(APPOINTMENT_PARAM);
  const toast = useToast();
  const today = todayIn(useTimeZone(), useNow());

  const [viewing, setViewing] = useState<Viewing | null>(null);
  // Following a link out of the panel leaves it behind.
  const [viewedOn, setViewedOn] = useState(pathname);
  if (viewedOn !== pathname) {
    setViewedOn(pathname);
    setViewing(null);
  }
  // Closed already, though the address takes a moment to say so.
  const [dismissedLink, setDismissedLink] = useState<string | null>(null);
  if (dismissedLink && !linked) setDismissedLink(null);
  const [booking, setBooking] = useState<{ prefill: BookingPrefill; turn: number } | null>(null);
  const [bookingOpen, setBookingOpen] = useState(false);

  const view = useCallback(
    (appointment: AppointmentWithRelations) =>
      setViewing({ id: appointment.id, known: appointment }),
    []
  );
  const book = useCallback((prefill: BookingPrefill = {}) => {
    setBooking((before) => ({ prefill, turn: (before?.turn ?? 0) + 1 }));
    setBookingOpen(true);
  }, []);
  const desk = useMemo(() => ({ view, book }), [view, book]);

  const shownId = viewing?.id ?? (linked !== dismissedLink ? linked : null);

  function closePanel() {
    setViewing(null);
    if (!linked) return;
    setDismissedLink(linked);
    const url = new URL(window.location.href);
    url.searchParams.delete(APPOINTMENT_PARAM);
    window.history.replaceState(null, "", url);
  }

  function announceBooked({ appointmentId, customerName, date, time }: Booked) {
    setBookingOpen(false);
    toast.add({
      title: `Booked ${customerName}`,
      description: `${formatDay(date, "long")} at ${formatClock(clockToMinutes(time))}`,
      actionProps: {
        children: "View",
        onClick: () => setViewing({ id: appointmentId, known: null }),
      },
    });
  }

  return (
    <DeskContext value={desk}>
      {children}
      <NewAppointmentDialog
        // Each time it opens it starts afresh, from what it was opened with.
        key={booking?.turn}
        open={bookingOpen}
        onOpenChange={setBookingOpen}
        options={options}
        prefill={{ ...booking?.prefill, date: booking?.prefill.date ?? today }}
        onBooked={announceBooked}
      />
      <AppointmentSheet
        appointmentId={shownId}
        known={viewing?.known ?? null}
        open={shownId !== null}
        onOpenChange={(open) => !open && closePanel()}
        options={options}
        onMoved={({ customer }, { date }) =>
          toast.add({ title: `Moved ${customer.name} to ${formatDay(date, "long")}` })
        }
      />
    </DeskContext>
  );
}

/** Opens the booking form from a page that is otherwise rendered on the server. */
export function NewAppointmentButton({
  prefill,
  children = "New appointment",
  ...props
}: { prefill?: BookingPrefill } & React.ComponentProps<typeof Button>) {
  const { book } = useAppointmentDesk();
  return (
    <Button {...props} onClick={() => book(prefill)}>
      <CalendarPlus data-icon="inline-start" />
      {children}
    </Button>
  );
}
