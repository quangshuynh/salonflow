import { describe, expect, it } from "vitest";

import { appointmentsCsv, customersCsv, exportFileName, toCsv } from "@/features/account/export";
import { appointment, customer, service, staffMember } from "@/test/fixtures";

const BOM = "\uFEFF";
const lines = (csv: string) => csv.replace(BOM, "").trimEnd().split("\r\n");

describe("a file a spreadsheet can open", () => {
  it("keeps commas, quotes and line breaks inside their own cell", () => {
    const csv = toCsv([["Name", "Note"], ["Lee, Avery", 'Said "hi"\nand left']]);
    expect(csv).toBe(`${BOM}Name,Note\r\n"Lee, Avery","Said ""hi""\nand left"\r\n`);
  });

  it("never lets something a stranger typed run as a formula", () => {
    // The booking form is public, and this file is opened by the salon.
    for (const typed of [
      '=HYPERLINK("https://evil.example","Click")',
      "+cmd|' /C calc'!A0",
      "-2+3",
      "@SUM(A1)",
      "\t=1+1",
      "\r=1+1",
      "  =1+1",
    ]) {
      const [cell] = lines(toCsv([[typed]]));
      expect(cell.replace(/^"/, "")).toMatch(/^'/);
    }
  });

  it("keeps every digit of a phone number", () => {
    // Read as numbers, these would be 15550101234, -1798 and 2079460018.
    expect(lines(toCsv([["+15550101234", "+1-555-010-1234", "02079460018"]]))).toEqual([
      "'+15550101234,'+1-555-010-1234,'02079460018",
    ]);
  });

  it("leaves everything else as it is", () => {
    expect(lines(toCsv([[-12.5, "(555) 010-1234", "555-0100", "0", 0, "80.00", null, ""]]))).toEqual([
      "-12.5,(555) 010-1234,555-0100,0,0,80.00,,",
    ]);
  });
});

describe("customers", () => {
  it("lists each with their history, dates as they were at the salon", () => {
    const csv = customersCsv(
      [
        customer({
          name: "Zoë Ångström",
          email: "zoe@example.com",
          phone: "",
          createdAt: "2026-01-02T03:00:00.000Z",
          lastVisit: "2026-06-02T03:30:00.000Z",
          totalVisits: 3,
          totalSpent: 142.5,
          noShows: 1,
        }),
      ],
      "America/Los_Angeles"
    );
    expect(lines(csv)).toEqual([
      "Name,Email,Phone,Customer since,Completed visits,Spent,No-shows,Last visit,Next visit",
      "Zoë Ångström,zoe@example.com,,2026-01-01,3,142.50,1,2026-06-01,",
    ]);
  });
});

describe("appointments", () => {
  it("says when, what, who and how much, on the salon's clock", () => {
    const csv = appointmentsCsv(
      [
        appointment({
          startsAt: "2026-06-16T01:00:00.000Z",
          endsAt: "2026-06-16T02:15:00.000Z",
          status: "no-show",
          price: 80,
          source: "online",
          customer: customer({ name: "Casey", email: "casey@example.com", phone: "555-0111" }),
          contactPhone: "555-0199",
          service: service({ name: "Color, full" }),
          staff: staffMember({ name: "Mai Tran" }),
          customerNote: "=1+1",
          staffNote: "Prefers tea",
        }),
      ],
      "America/Los_Angeles"
    );
    expect(lines(csv)).toEqual([
      "Date,Starts,Ends,Time zone,Status,Service,Price,With,Customer,Email,Phone,Booked,Customer's note,Team's note",
      `2026-06-15,18:00,19:15,America/Los_Angeles,no-show,"Color, full",80.00,Mai Tran,Casey,casey@example.com,555-0199,online,'=1+1,Prefers tea`,
    ]);
  });

  it("has its headings even when there is nothing yet", () => {
    expect(lines(appointmentsCsv([], "UTC"))).toHaveLength(1);
    expect(lines(customersCsv([], "UTC"))).toHaveLength(1);
  });
});

it("names the file after the salon, what is in it and its date there", () => {
  const now = Date.parse("2026-06-16T02:00:00Z");
  const name = (salon: string) => exportFileName("customers.csv", { salon, timeZone: "America/Los_Angeles", now });
  expect(name("Harbor & Vine Salon")).toBe("harbor-vine-salon-customers-2026-06-15.csv");
  // Whatever it is called, the name is safe in a header and on a disk.
  expect(name('Évä "x"; ../../etc')).toMatch(/^[a-z0-9-]+-customers-2026-06-15\.csv$/);
  expect(name("美容室")).toBe("salon-customers-2026-06-15.csv");
});
