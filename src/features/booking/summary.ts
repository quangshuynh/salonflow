import type { Booking } from "@/features/booking/types";
import { formatDay, formatTime, sentence } from "@/lib/format";
import { toZoned } from "@/lib/time";

/** What has just happened, when that is why somebody is looking. */
export type BookingNews = "booked" | "moved" | null;

export type BookingSummary = {
  title: string;
  text: string;
  /** Still going ahead, as far as anyone knows. */
  upcoming: boolean;
  canMove: boolean;
  canCancel: boolean;
  canRebook: boolean;
  /** Until when it can be changed, or why it can't. Null once it's over. */
  terms: string | null;
  /** What the page's own address is good for. Null once it's over. */
  aboutLink: string | null;
};

type Words = Pick<BookingSummary, "title" | "text">;

function waiting(salon: string, news: BookingNews): Words {
  const title = news ? "Request sent" : "Waiting for the salon";
  const what = news === "moved" ? "the new time" : "your appointment";
  return { title, text: `${salon} still has to confirm ${what}. It's held for you until they answer.` };
}

function over({ status, endsAt, cancellation, salon }: Booking, now: number): Words {
  const instead = salon.acceptingBookings
    ? "Contact them, or pick another time."
    : "Contact them to find another time.";
  switch (status) {
    case "cancelled": {
      if (cancellation === "declined") {
        return {
          title: "Your request was declined",
          text: `${salon.name} can't take you at this time. ${instead}`,
        };
      }
      const how =
        cancellation === "salon"
          ? `${salon.name} cancelled it. If you didn't expect that, contact them.`
          : `${salon.name} can see that, and the time is free for somebody else.`;
      return {
        title: "This appointment is cancelled",
        text: `${how} If it's in your calendar, remove it there too.`,
      };
    }
    case "no-show":
      return {
        title: "This appointment was missed",
        text: `${salon.name} marked it that way. Contact them if that isn't right.`,
      };
    case "pending":
      return {
        title: "This request was never confirmed",
        text: `Its time has passed and ${salon.name} didn't answer. ${instead}`,
      };
    case "confirmed":
      if (now < Date.parse(endsAt)) {
        return {
          title: "This appointment has started",
          text: sentence(`If you're running late, contact ${salon.name}`),
        };
      }
    // falls through
    default:
      return {
        title: "This appointment is over",
        text: sentence(`Thanks for visiting ${salon.name}`),
      };
  }
}

/** Everything a booking's own page says and offers, given how things stand. */
export function bookingSummary(
  booking: Booking,
  {
    now,
    news,
    emailed = false,
  }: {
    now: number;
    news: BookingNews;
    /** Whether the salon's messages reach people, each with a link back here. */
    emailed?: boolean;
  }
): BookingSummary {
  const { status, startsAt, canChange, changeDeadline, salon } = booking;
  const upcoming = (status === "pending" || status === "confirmed") && Date.parse(startsAt) > now;
  if (!upcoming) {
    return {
      ...over(booking, now),
      upcoming,
      canMove: false,
      canCancel: false,
      canRebook: salon.acceptingBookings,
      terms: null,
      aboutLink: null,
    };
  }

  const words: Words =
    status === "pending"
      ? waiting(salon.name, news)
      : {
          title: news === "moved" ? "Your appointment has moved" : "You're booked",
          text: `${salon.name} is expecting you${news === "moved" ? " at the new time" : ""}.`,
        };

  const canMove = canChange && salon.acceptingBookings;
  const deadline = Date.parse(changeDeadline);
  const until =
    status === "pending"
      ? "it starts"
      : `${formatDay(toZoned(deadline, salon.timeZone).date, "long")} at ${formatTime(deadline, salon.timeZone)}`;
  let terms = `It's too close to the appointment to change it here. Contact ${salon.name} instead.`;
  if (canMove) terms = `You can move or cancel it here until ${until}.`;
  else if (canChange) {
    terms = sentence(`You can cancel it here until ${until}. To move it, contact ${salon.name}`);
  }

  return {
    ...words,
    upcoming,
    canMove,
    canCancel: canChange,
    canRebook: false,
    terms,
    aboutLink: emailed
      ? "It's in the email about this appointment too. Anyone who has it can change or cancel, so keep it to yourself."
      : "It's the only way back here to change or cancel, and nobody will send it to you. Anyone who has it can do the same.",
  };
}
