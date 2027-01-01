import { describe, expect, it } from "vitest";

import { calendarFile } from "@/features/booking/calendar-file";

const EVENT = {
  uid: "abc123",
  startsAt: "2026-06-22T14:00:00+00:00",
  endsAt: "2026-06-22T15:00:00+00:00",
  title: "Cut, Color & Style; at Glow",
  location: "123 Main St, San Jose",
  description: "With Ana\nChange or cancel: https://example.com/booking/xyz",
  status: "confirmed" as const,
  now: Date.parse("2026-06-16T20:00:00Z"),
};

/** Reverses the format's 75-byte line folding. */
const unfold = (file: string) => file.replace(/\r\n[ \t]/g, "");

describe("the calendar file", () => {
  it("is an event at the right instant, whatever zone it is opened in", () => {
    const file = calendarFile(EVENT);
    expect(file).toMatch(/^BEGIN:VCALENDAR\r\n/);
    expect(file).toMatch(/END:VCALENDAR\r\n$/);
    expect(file).toContain("DTSTART:20260622T140000Z\r\n");
    expect(file).toContain("DTEND:20260622T150000Z\r\n");
    expect(file).toContain("DTSTAMP:20260616T200000Z\r\n");
  });

  it("lets a later copy replace an earlier one, for as long as calendars can count", () => {
    const copy = (now: number) =>
      Number(/^SEQUENCE:(\d+)\r$/m.exec(calendarFile({ ...EVENT, now }))?.[1]);
    expect(copy(EVENT.now)).toBeGreaterThan(0);
    expect(copy(EVENT.now + 60_000)).toBeGreaterThan(copy(EVENT.now));
    expect(copy(Date.parse("2100-01-01T00:00:00Z"))).toBeLessThan(2 ** 31);
  });

  it("escapes what would otherwise end a field early", () => {
    const file = unfold(calendarFile(EVENT));
    expect(file).toContain("SUMMARY:Cut\\, Color & Style\\; at Glow\r\n");
    expect(file).toContain("LOCATION:123 Main St\\, San Jose\r\n");
    expect(file).toContain("DESCRIPTION:With Ana\\nChange or cancel: https://example.com/booking/xyz\r\n");
  });

  it("can't be given extra fields by a name with a line break in it", () => {
    const file = calendarFile({ ...EVENT, title: "Cut\r\nATTACH:https://evil.example" });
    expect(file).not.toMatch(/^ATTACH/m);
  });

  it("keeps every line within 75 bytes, without splitting a character", () => {
    const file = calendarFile({ ...EVENT, title: "Coloración à la crème 💇‍♀️ ".repeat(8) });
    for (const line of file.split("\r\n")) {
      expect(Buffer.byteLength(line, "utf8")).toBeLessThanOrEqual(75);
      expect(line).not.toMatch(/\uFFFD/);
    }
    expect(unfold(file)).toContain("Coloración à la crème 💇‍♀️ ".repeat(8).trim());
  });

  it("marks a request as tentative until the salon confirms it", () => {
    expect(calendarFile(EVENT)).toContain("STATUS:CONFIRMED");
    expect(calendarFile({ ...EVENT, status: "pending" })).toContain("STATUS:TENTATIVE");
    expect(calendarFile({ ...EVENT, status: "cancelled" })).toContain("STATUS:CANCELLED");
  });
});
