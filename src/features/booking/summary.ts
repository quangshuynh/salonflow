import type { Booking } from "@/features/booking/types";
import { formatDay, formatTime, formatWait, sentence } from "@/lib/format";
import { MINUTE_MS, toZoned } from "@/lib/time";

/**
 * What has just happened, when that is why somebody is looking. "earlier" is
 * for a booking that an earlier try made, when they have asked for another.
 */
export type BookingNews = "booked" | "earlier" | "moved" | null;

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

const EARLIER =
  "An earlier try went through after all, for the appointment below. What you picked after that wasn't booked.";

function waiting(salon: string, news: BookingNews, emailed: boolean): Words {
  const what =
    news === "moved" ? "the new time" : news === "earlier" ? "this one" : "your appointment";
  const answer = emailed
    ? "It's held for you until they answer, and you'll hear by email."
    : "It's held for you until they answer. Open this page again to see if they have.";
  const text = `${salon} still has to confirm ${what}. ${answer}`;
  if (news === "earlier") return { title: "Your request was already sent", text: `${EARLIER} ${text}` };
  return { title: news ? "Request sent" : "Waiting for the salon", text };
}

function expected(salon: string, news: BookingNews): Words {
  switch (news) {
    case "earlier":
      return { title: "You're already booked", text: EARLIER };
    case "moved":
      return {
        title: "Your appointment has moved",
        text: `${salon} is expecting you at the new time.`,
      };
    default:
      return { title: "You're booked", text: `${salon} is expecting you.` };
  }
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

/** What people can count on before they book, given when it would be. */
export function promisedChanges(startsAt: string, changeNoticeMin: number, now: number): string {
  if (changeNoticeMin === 0) return "You can move or cancel it online until it starts.";
  const notice = formatWait(changeNoticeMin);
  return now <= Date.parse(startsAt) - changeNoticeMin * MINUTE_MS
    ? `You can move or cancel it online until ${notice} before. After that, contact the salon.`
    : `It's less than ${notice} away, so once it's confirmed it can't be moved or cancelled online. Contact the salon for that.`;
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

  const words =
    status === "pending" ? waiting(salon.name, news, emailed) : expected(salon.name, news);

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
