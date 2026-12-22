import { BookingMessage } from "@/components/booking/booking-frame";

export default function NoBookingPage() {
  return (
    <BookingMessage title="There's no booking page here">
      <p>
        The address may have a typo in it, or the salon may have paused online booking. Contact the
        salon to make an appointment.
      </p>
    </BookingMessage>
  );
}
