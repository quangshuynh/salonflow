import { describe, expect, it } from "vitest";

import { buildDemoSalon, DEMO_TIME_ZONE } from "@/features/demo/dataset";
import { staffTimeProblems } from "@/features/scheduling/availability";
import { addDays, toZoned, todayIn, zonedToInstant } from "@/lib/time";

/** A Tuesday, 1 PM in the demo salon. */
const NOW = Date.parse("2026-06-16T20:00:00Z");

describe("the demo salon", () => {
  it("is the same salon every time it is built", () => {
    expect(buildDemoSalon(NOW)).toEqual(buildDemoSalon(NOW));
  });

  it("does not depend on the machine's own time zone", () => {
    // Dates are the salon's, so a build server in UTC shows the same day.
    const { appointments } = buildDemoSalon(NOW);
    const hours = appointments.map(({ startsAt }) =>
      Math.floor(toZoned(Date.parse(startsAt), DEMO_TIME_ZONE).minutes / 60)
    );
    expect(Math.min(...hours)).toBeGreaterThanOrEqual(9);
    expect(Math.max(...hours)).toBeLessThan(19);
  });

  it("keeps the appointments a visitor has already seen as the days pass", () => {
    const today = buildDemoSalon(NOW);
    const tomorrow = buildDemoSalon(NOW + 86_400_000);
    const later = new Map(tomorrow.appointments.map((a) => [a.id, a]));

    const soon = today.appointments.filter(
      ({ startsAt }) => Date.parse(startsAt) > NOW && Date.parse(startsAt) < NOW + 14 * 86_400_000
    );
    expect(soon.length).toBeGreaterThan(20);
    for (const appointment of soon) {
      expect(later.get(appointment.id)).toMatchObject({
        startsAt: appointment.startsAt,
        staffId: appointment.staffId,
        customerId: appointment.customerId,
        serviceId: appointment.serviceId,
      });
    }
  });

  it("has a believable day whichever weekday it is opened on", () => {
    for (let day = 0; day < 7; day += 1) {
      const now = NOW + day * 86_400_000;
      const today = todayIn(DEMO_TIME_ZONE, now);
      const { appointments } = buildDemoSalon(now);
      const todays = appointments.filter(
        ({ startsAt }) => toZoned(Date.parse(startsAt), DEMO_TIME_ZONE).date === today
      );
      expect(todays.length).toBeGreaterThanOrEqual(5);
      expect(todays.length).toBeLessThanOrEqual(30);
    }
  });

  it("never double-books anyone or works outside their hours", () => {
    const { appointments, services, team, closures } = buildDemoSalon(NOW);
    const active = appointments.filter(({ status }) => status !== "cancelled" && status !== "no-show");

    for (const appointment of active) {
      const member = team.find(({ id }) => id === appointment.staffId)!;
      const service = services.find(({ id }) => id === appointment.serviceId)!;
      expect(member.serviceIds).toContain(service.id);

      const others = active.filter(
        (other) => other.staffId === appointment.staffId && other.id !== appointment.id
      );
      const problems = staffTimeProblems({
        timeZone: DEMO_TIME_ZONE,
        closures,
        service,
        startsAt: Date.parse(appointment.startsAt),
        staff: {
          staffId: member.id,
          hours: member.hours,
          breaks: member.breaks,
          timeOff: member.timeOff.map(({ startsAt, endsAt }) => ({
            startsAt: Date.parse(startsAt),
            endsAt: Date.parse(endsAt),
          })),
          busy: others.map(({ startsAt, endsAt }) => ({
            startsAt: Date.parse(startsAt),
            endsAt: Date.parse(endsAt),
          })),
        },
      });
      expect([appointment.id, problems]).toEqual([appointment.id, []]);
    }
  });

  it("has finished everything that is over and nothing that isn't", () => {
    for (const { startsAt, endsAt, status } of buildDemoSalon(NOW).appointments) {
      const open = status === "pending" || status === "confirmed";
      if (Date.parse(endsAt) <= NOW) expect(open).toBe(false);
      if (Date.parse(startsAt) > NOW) expect(["completed", "no-show"]).not.toContain(status);
    }
  });

  it("adds customers up from the appointments they are shown with", () => {
    const { appointments, customers } = buildDemoSalon(NOW);
    for (const customer of customers) {
      const completed = appointments.filter(
        (a) => a.customerId === customer.id && a.status === "completed"
      );
      expect(customer.totalVisits).toBe(completed.length);
      expect(customer.totalSpent).toBe(completed.reduce((sum, a) => sum + a.price, 0));
    }
    expect(customers.some(({ totalVisits }) => totalVisits > 3)).toBe(true);
    expect(customers.some(({ totalVisits }) => totalVisits === 0)).toBe(true);
  });

  it("covers enough of the past for reports and of the future for booking", () => {
    const { appointments } = buildDemoSalon(NOW);
    const today = todayIn(DEMO_TIME_ZONE, NOW);
    const dates = appointments.map(({ startsAt }) => toZoned(Date.parse(startsAt), DEMO_TIME_ZONE).date);
    expect(dates[0] <= addDays(today, -85)).toBe(true);
    expect(dates.at(-1)! >= addDays(today, 14)).toBe(true);
  });

  it("contains nobody real", () => {
    const { customers, business } = buildDemoSalon(NOW);
    for (const { email, phone } of customers) {
      expect(email).toMatch(/@example\.com$/);
      expect(phone).toMatch(/^\(555\)/);
    }
    expect(business.email).toMatch(/example\.com$/);
  });

  it("can hide what was booked after a visitor started changing things", () => {
    const anchor = NOW - 6 * 3_600_000;
    const booked = (salon: ReturnType<typeof buildDemoSalon>) =>
      salon.appointments.filter(({ createdAt }) => Date.parse(createdAt) > anchor).length;
    expect(booked(buildDemoSalon(NOW))).toBeGreaterThan(0);
    expect(booked(buildDemoSalon(NOW, anchor))).toBe(0);
  });

  it("is closed on public holidays", () => {
    const winter = zonedToInstant("2026-12-20", 720, DEMO_TIME_ZONE);
    const { closures, appointments } = buildDemoSalon(winter);
    expect(closures.map(({ startsOn }) => startsOn)).toContain("2026-12-25");
    expect(
      appointments.some(
        ({ startsAt }) => toZoned(Date.parse(startsAt), DEMO_TIME_ZONE).date === "2026-12-25"
      )
    ).toBe(false);
  });
});
