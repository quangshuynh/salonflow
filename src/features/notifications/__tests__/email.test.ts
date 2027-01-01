import { describe, expect, it } from "vitest";

import { BRAND_COLORS, type Booking } from "@/features/booking/types";
import { writeEmail } from "@/features/notifications/email";
import { NOTIFICATION_KINDS, type NotificationKind } from "@/features/notifications/types";

const CONFIRMED: Booking = {
  status: "confirmed",
  startsAt: "2026-06-22T16:00:00.000Z",
  endsAt: "2026-06-22T17:00:00.000Z",
  price: 55,
  contactName: "Grace Hall",
  service: { id: "srv-1", name: "Haircut" },
  staff: { id: "stf-1", name: "Mai Tran" },
  staffRequested: true,
  changeDeadline: "2026-06-21T16:00:00.000Z",
  canChange: true,
  cancellation: null,
  salon: {
    slug: "glow-and-co",
    name: "Glow & Co.",
    brandColor: "rose",
    email: "hello@glow.example",
    phone: "(555) 010-2000",
    address: "12 Main St",
    timeZone: "America/Los_Angeles",
    acceptingBookings: true,
    changeNoticeMin: 1440,
    maxAdvanceDays: 60,
  },
};
const PENDING: Booking = { ...CONFIRMED, status: "pending" };
const CANCELLED: Booking = { ...CONFIRMED, status: "cancelled", canChange: false };

const HOW_IT_STANDS: Record<NotificationKind, Booking> = {
  requested: PENDING,
  booked: CONFIRMED,
  confirmed: CONFIRMED,
  declined: CANCELLED,
  cancelled: CANCELLED,
  changed: CONFIRMED,
  reminder: CONFIRMED,
};
const SITE = "https://salonflow.example";
const MANAGE = `${SITE}/booking/secret-token`;
const BOOK = `${SITE}/book/glow-and-co`;

const write = (kind: NotificationKind, booking = HOW_IT_STANDS[kind]) =>
  writeEmail({ kind, booking, token: "secret-token", siteUrl: SITE });

describe("what customers are written", () => {
  it.each(NOTIFICATION_KINDS)("%s: says what, with whom and when", (kind) => {
    const { subject, text, html } = write(kind);
    // Enough to recognise it in a full inbox, without opening it.
    expect(subject).toMatch(/: Haircut, Mon, Jun 22 at 9:00 AM$/);
    for (const part of ["Haircut", "Mai Tran", "Monday, June 22, 2026", "9:00 AM", "Pacific Time"]) {
      expect(text).toContain(part);
      expect(html).toContain(part);
    }
    expect(text).toContain("Hi Grace Hall,");
    expect(text).toContain("(555) 010-2000");
  });

  it.each(NOTIFICATION_KINDS)("%s: ends its sentences once, whatever the salon is called", (kind) => {
    const locked = { ...HOW_IT_STANDS[kind], canChange: false };
    for (const { text } of [write(kind), write(kind, locked)]) expect(text).not.toContain("..");
  });

  it("never calls something booked that the salon hasn't agreed to", () => {
    for (const email of [write("requested"), write("changed", PENDING)]) {
      expect(email.subject).not.toMatch(/booked|confirmed/i);
      expect(email.text).toContain("Glow & Co. still has to confirm");
      expect(email.text).not.toMatch(/you're booked|is expecting you/i);
    }
  });

  it("links to the booking while there is one, and to the salon's page after", () => {
    for (const kind of ["requested", "booked", "confirmed", "changed", "reminder"] as const) {
      const { text, html } = write(kind);
      expect(text).toContain(MANAGE);
      expect(html).toContain(`href="${MANAGE}"`);
    }
    for (const kind of ["declined", "cancelled"] as const) {
      const { text, html } = write(kind);
      expect(text).toContain(BOOK);
      expect(html).toContain(`href="${BOOK}"`);
      expect(text + html).not.toContain("secret-token");
    }
  });

  it("doesn't send anyone to a page that takes no bookings", () => {
    const paused = { ...CANCELLED, salon: { ...CANCELLED.salon, acceptingBookings: false } };
    expect(write("cancelled", paused).text).not.toContain("/book/");
  });

  it("says until when it can be changed, or whom to ask", () => {
    expect(write("booked").text).toContain(
      "You can move or cancel it until Sunday, June 21 at 9:00 AM."
    );
    expect(write("requested").text).toContain("You can move or cancel it until it starts.");
    expect(write("reminder", { ...CONFIRMED, canChange: false }).text).toContain(
      "To change it, contact Glow & Co."
    );
    const paused = { ...CONFIRMED, salon: { ...CONFIRMED.salon, acceptingBookings: false } };
    expect(write("booked", paused).text).toContain("You can cancel it until Sunday");
  });

  it("doesn't tell a stranger to cancel what can't be cancelled any more", () => {
    // Anyone can type anyone's address, also for a visit this afternoon.
    expect(write("booked").text).toContain("cancel it from the link above");
    const today = write("booked", { ...CONFIRMED, canChange: false }).text;
    expect(today).not.toContain("cancel it");
    expect(today).toContain("If it wasn't you, tell Glow & Co.");
  });

  it("says that somebody is expected along with the time that changed", () => {
    // It can be the first thing they hear after asking for another one.
    expect(write("changed").text).toContain(
      "Your appointment has changed. Glow & Co. is expecting you at the time below."
    );
  });

  it("treats everything people typed as text", () => {
    const { html, text } = write("booked", {
      ...CONFIRMED,
      service: { id: "srv-1", name: '<img src=x onerror="alert(1)">' },
      salon: { ...CONFIRMED.salon, name: "Glow <b>&</b> Co." },
    });
    expect(html).not.toMatch(/<img|<b>/);
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(text).toContain("Glow <b>&</b> Co.");
  });

  it("doesn't pass on a message somebody typed as their name", () => {
    // The form is public and the address can be anyone's, so whatever is
    // typed as a name would otherwise reach a stranger's inbox.
    for (const contactName of [
      "You won! www.prizes.example",
      "visit prizes.example",
      "Call 0900 555 1234",
      "Your account is locked so call your bank at once",
    ]) {
      const { text, html } = write("requested", { ...PENDING, contactName });
      expect(text).toMatch(/^Hello,/);
      expect(text + html).not.toContain(contactName);
    }
    for (const contactName of ["Zoë O’Brien-Núñez", "J.R. Smith", "María de los Ángeles García López", "李小龍"]) {
      expect(write("booked", { ...CONFIRMED, contactName }).text).toContain(`Hi ${contactName},`);
    }
  });

  it("tells someone who didn't book what to do about it", () => {
    for (const kind of ["requested", "booked"] as const) {
      expect(write(kind).text).toMatch(/wasn't you/);
    }
  });

  it("keeps the subject on one line", () => {
    const { subject } = write("booked", {
      ...CONFIRMED,
      service: { id: "srv-1", name: "Haircut\r\nBcc: everyone@example.com" },
    });
    expect(subject).not.toMatch(/[\r\n]/);
  });

  it("writes white on every accent so that it can be read", () => {
    const luminance = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((at) => {
        const part = parseInt(hex.slice(at, at + 2), 16) / 255;
        return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const accents = BRAND_COLORS.map((brandColor) => {
      const { html } = write("booked", {
        ...CONFIRMED,
        salon: { ...CONFIRMED.salon, brandColor },
      });
      return html.match(/background:(#[0-9a-f]{6});color:#ffffff/)?.[1];
    });
    expect(new Set(accents).size).toBe(BRAND_COLORS.length);
    for (const accent of accents) expect(1.05 / (luminance(accent!) + 0.05)).toBeGreaterThan(4.5);
  });
});
