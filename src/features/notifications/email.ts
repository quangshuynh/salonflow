import { bookingPath, managePath } from "@/features/booking/paths";
import type { Booking, BrandColor } from "@/features/booking/types";
import type { DueNotification, Email, NotificationKind } from "@/features/notifications/types";
import { formatDay, formatMoney, formatTime, sentence, zoneLabel } from "@/lib/format";
import { toZoned } from "@/lib/time";

/**
 * What customers are written, as plain text and as HTML from the same words.
 *
 * Plain functions: the settings page shows owners exactly what would go out,
 * and tests can read every message.
 */

/** Emails can't use the app's CSS variables. These are its light accents. */
const ACCENTS: Record<BrandColor, string> = {
  emerald: "#007a55",
  rose: "#c70036",
  violet: "#7008e7",
  sky: "#0069a8",
  amber: "#bb4d00",
  slate: "#314158",
};

type Words = {
  /** What happened, for the start of the subject. */
  news: string;
  opening: string;
};

function words(kind: NotificationKind, { status, salon }: Booking): Words {
  const waiting = `${salon.name} still has to confirm it. The time is held for you until they answer.`;
  switch (kind) {
    case "requested":
      return { news: "Request sent", opening: `We've passed on your request. ${waiting}` };
    case "booked":
      return { news: "You're booked", opening: `${salon.name} is expecting you.` };
    case "confirmed":
      return { news: "Confirmed", opening: `${salon.name} confirmed your appointment.` };
    case "declined":
      return { news: "Declined", opening: `${salon.name} can't take you at this time.` };
    case "cancelled":
      return {
        news: "Cancelled",
        opening: sentence(
          `This appointment is cancelled. If you didn't expect that, contact ${salon.name}`
        ),
      };
    case "changed":
      return {
        news: "Changed",
        opening:
          status === "pending"
            ? `Your request has changed. ${waiting}`
            : `Your appointment has changed. ${salon.name} is expecting you at the time below.`,
      };
    case "reminder":
      return { news: "Reminder", opening: `${salon.name} is expecting you soon.` };
  }
}

export function writeEmail({
  kind,
  booking,
  token,
  siteUrl,
}: Pick<DueNotification, "kind" | "booking" | "token"> & { siteUrl: string }): Email {
  const { salon, service, staff, startsAt, price } = booking;
  const { news, opening } = words(kind, booking);
  const gone = kind === "declined" || kind === "cancelled";
  const { date } = toZoned(Date.parse(startsAt), salon.timeZone);
  const time = formatTime(startsAt, salon.timeZone);

  const letter: Letter = {
    greeting: isName(booking.contactName) ? `Hi ${booking.contactName},` : "Hello,",
    opening,
    salon: salon.name,
    accent: ACCENTS[salon.brandColor],
    card: [
      ["For", service.name],
      ["With", staff.name],
      ["On", formatDay(date, "full")],
      ["At", `${time} (${zoneLabel(salon.timeZone, Date.parse(startsAt))})`],
      ...(gone ? [] : ([["Price", formatMoney(price)]] as [string, string][])),
    ],
    crossedOut: gone,
    link: gone ? rebook(booking, siteUrl) : manage(booking, token, siteUrl),
    after: gone ? [] : [terms(booking)],
    contact: [salon.address, salon.phone, salon.email].filter((line) => line !== null),
    // Anyone can type anyone's address into a public form.
    footer: sentence(
      kind === "requested" || kind === "booked"
        ? `Someone booked at ${salon.name} with this email address. If it wasn't you, ${
            booking.canChange ? "cancel it from the link above" : `tell ${salon.name}`
          }`
        : `You're getting this because of a booking at ${salon.name}`
    ),
  };
  const subject = `${news}: ${service.name}, ${formatDay(date)} at ${time}`;
  return {
    subject: subject.replace(/\s+/g, " "),
    text: toText(letter),
    html: toHtml(letter),
  };
}

/**
 * Whether what was typed as a name can be repeated to whoever has the email
 * address. Without this, the booking form would send strangers any message.
 */
function isName(typed: string): boolean {
  return (
    typed.length <= 40 &&
    /^\p{L}[\p{L}\p{M}'’. -]*$/u.test(typed) &&
    // "prizes.example" is an address; "J.R. Smith" isn't.
    !/\.[\p{L}\p{M}-]{2}/u.test(typed)
  );
}

type Link = { label: string; href: string };

function manage({ canChange }: Booking, token: string, siteUrl: string): Link {
  return {
    label: canChange ? "See or change your appointment" : "See your appointment",
    href: new URL(managePath(token), siteUrl).href,
  };
}

function rebook({ salon }: Booking, siteUrl: string): Link | null {
  if (!salon.acceptingBookings) return null;
  return { label: "Pick another time", href: new URL(bookingPath(salon.slug), siteUrl).href };
}

function terms({ status, canChange, changeDeadline, salon }: Booking): string {
  if (!canChange) return sentence(`To change it, contact ${salon.name}`);
  const deadline = Date.parse(changeDeadline);
  const until =
    status === "pending"
      ? "it starts"
      : `${formatDay(toZoned(deadline, salon.timeZone).date, "long")} at ${formatTime(deadline, salon.timeZone)}`;
  const what = salon.acceptingBookings ? "move or cancel" : "cancel";
  return `You can ${what} it until ${until}. Anyone with the link can too, so keep it to yourself.`;
}

// ── Putting it on paper ──────────────────────────────────────────────────

type Letter = {
  greeting: string;
  opening: string;
  salon: string;
  accent: string;
  card: [label: string, value: string][];
  crossedOut: boolean;
  link: Link | null;
  after: string[];
  contact: string[];
  footer: string;
};

function toText({ greeting, opening, salon, card, link, after, contact, footer }: Letter): string {
  const width = Math.max(...card.map(([label]) => label.length));
  return [
    greeting,
    opening,
    card.map(([label, value]) => `${label.padEnd(width)}  ${value}`).join("\n"),
    link && `${link.label}:\n${link.href}`,
    ...after,
    [salon, ...contact].join("\n"),
    footer,
  ]
    .filter(Boolean)
    .join("\n\n")
    .concat("\n");
}

/** Tables and inline styles, because that is what mail programs agree on. */
function toHtml(letter: Letter): string {
  const { greeting, opening, salon, accent, card, crossedOut, link, after, contact, footer } = letter;
  const paragraph = (text: string, style = "") =>
    `<p style="margin:0 0 16px;${style}">${escapeHtml(text)}</p>`;
  const quiet = "font-size:14px;color:#52525b;";
  const rows = card.map(
    ([label, value]) => `
          <tr>
            <td style="padding:6px 16px 6px 20px;font-size:14px;color:#52525b;vertical-align:baseline;white-space:nowrap;">${escapeHtml(label)}</td>
            <td style="padding:6px 20px 6px 0;width:100%;font-weight:600;vertical-align:baseline;${crossedOut ? "text-decoration:line-through;color:#52525b;" : ""}">${escapeHtml(value)}</td>
          </tr>`
  );
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<meta name="color-scheme" content="light">
</head>
<body style="margin:0;padding:24px 16px;background:#ffffff;">
  <table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:480px;margin:0 auto;font-family:system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:#18181b;">
    <tr><td>
      ${paragraph(greeting)}
      ${paragraph(opening)}
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:8px 0 24px;border:1px solid #e4e4e7;border-radius:12px;border-collapse:separate;overflow:hidden;">
          <tr>
            <td colspan="2" style="padding:14px 20px;background:${accent};color:#ffffff;font-weight:600;">${escapeHtml(salon)}</td>
          </tr>
          <tr><td colspan="2" style="height:10px;line-height:10px;">&nbsp;</td></tr>${rows.join("")}
          <tr><td colspan="2" style="height:10px;line-height:10px;">&nbsp;</td></tr>
      </table>${
        link
          ? `
      <p style="margin:0 0 24px;"><a href="${escapeHtml(link.href)}" target="_blank" style="display:inline-block;padding:11px 18px;background:${accent};color:#ffffff;border-radius:10px;font-weight:600;text-decoration:none;">${escapeHtml(link.label)}</a></p>`
          : ""
      }
      ${after.map((text) => paragraph(text, quiet)).join("\n      ")}
      <p style="margin:24px 0 16px;padding-top:16px;border-top:1px solid #e4e4e7;${quiet}">${[salon, ...contact].map(escapeHtml).join("<br>")}</p>
      ${paragraph(footer, "font-size:13px;color:#52525b;")}
    </td></tr>
  </table>
</body>
</html>
`;
}

function escapeHtml(text: string): string {
  const entities: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };
  return text.replace(/[&<>"']/g, (character) => entities[character]);
}
