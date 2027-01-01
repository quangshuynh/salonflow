import { BookingMessage } from "@/components/booking/booking-frame";

export default function NoBooking() {
  return (
    <BookingMessage title="We can't find this appointment">
      <p>
        Check that you have the whole link. Links also stop working 30 days after the visit.
      </p>
      <p>To change an appointment without its link, contact the salon.</p>
    </BookingMessage>
  );
}
