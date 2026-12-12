import { describe, expect, it } from "vitest";
import { bookingCalendar, escapeText, foldLine, formatIcsDate } from "../../src/util/ics.js";
import type { BookingDetail } from "../../src/types.js";

const booking: BookingDetail = {
  id: 7,
  equipmentId: 3,
  userId: 2,
  startsAt: "2030-01-15T10:00:00.000Z",
  endsAt: "2030-01-15T11:30:00.000Z",
  note: "Client demo; bring HDMI, USB-C",
  status: "confirmed",
  createdAt: "2030-01-10T08:00:00.000Z",
  cancelledAt: null,
  equipmentName: "Projector A",
  userName: "Alice",
};

describe("escapeText", () => {
  it("escapes backslashes, separators and line breaks", () => {
    expect(escapeText("a\\b;c,d")).toBe("a\\\\b\\;c\\,d");
    expect(escapeText("one\ntwo\r\nthree\rfour")).toBe("one\\ntwo\\nthree\\nfour");
  });
});

describe("formatIcsDate", () => {
  it("writes UTC date-times in basic format", () => {
    expect(formatIcsDate(new Date("2030-01-05T07:05:00.000Z"))).toBe("20300105T070500Z");
  });
});

describe("foldLine", () => {
  it("leaves short lines alone", () => {
    expect(foldLine("SUMMARY:Projector")).toBe("SUMMARY:Projector");
  });

  it("folds at 75 octets without splitting characters", () => {
    const folded = foldLine(`DESCRIPTION:${"é".repeat(60)}`);
    const lines = folded.split("\r\n");
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(lines.slice(1).every((line) => line.startsWith(" "))).toBe(true);
    expect(lines.map((line, i) => (i === 0 ? line : line.slice(1))).join("")).toBe(`DESCRIPTION:${"é".repeat(60)}`);
  });
});

describe("foldLine with wider characters", () => {
  it("never splits a four-byte character and keeps 75-octet lines whole", () => {
    expect(foldLine("x".repeat(75))).toBe("x".repeat(75));
    const line = `DESCRIPTION:${"🎥".repeat(30)}`;
    const lines = foldLine(line).split("\r\n");
    for (const part of lines) expect(Buffer.byteLength(part)).toBeLessThanOrEqual(75);
    expect(lines.join("")).not.toContain("\uFFFD");
    expect(lines.map((part, i) => (i === 0 ? part : part.slice(1))).join("")).toBe(line);
  });
});

describe("bookingCalendar", () => {
  it("describes the booking as one event", () => {
    const text = bookingCalendar(booking, new Date("2030-01-14T12:00:00Z"));
    expect(text.endsWith("\r\n")).toBe(true);
    expect(text.split("\r\n")).toEqual([
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Gearroom//Bookings//EN",
      "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      "UID:booking-7@gearroom",
      "DTSTAMP:20300114T120000Z",
      "DTSTART:20300115T100000Z",
      "DTEND:20300115T113000Z",
      "SUMMARY:Projector A",
      "DESCRIPTION:Client demo\\; bring HDMI\\, USB-C",
      "STATUS:CONFIRMED",
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ]);
  });

  it("leaves out the description when there is no note", () => {
    const text = bookingCalendar({ ...booking, note: "" }, new Date("2030-01-14T12:00:00Z"));
    expect(text).not.toContain("DESCRIPTION");
    expect(text).toContain("SUMMARY:Projector A\r\nSTATUS:CONFIRMED\r\n");
  });

  it("keeps a multi-line note inside the description", () => {
    const text = bookingCalendar({ ...booking, note: "line one\nEND:VEVENT" }, new Date("2030-01-14T12:00:00Z"));
    expect(text).toContain("DESCRIPTION:line one\\nEND:VEVENT\r\n");
    expect(text.match(/^END:VEVENT$/gm)).toHaveLength(1);
  });
});
