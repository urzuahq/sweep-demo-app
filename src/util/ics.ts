import type { BookingDetail } from "../types.js";

const CRLF = "\r\n";
const MAX_LINE_OCTETS = 75;

export function escapeText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

export function formatIcsDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}T${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}Z`;
}

/** Folds a content line so no physical line exceeds 75 octets, without splitting a character. */
export function foldLine(line: string): string {
  const parts: string[] = [];
  let current = "";
  let size = 0;
  for (const ch of line) {
    const octets = Buffer.byteLength(ch);
    const limit = parts.length === 0 ? MAX_LINE_OCTETS : MAX_LINE_OCTETS - 1;
    if (size + octets > limit) {
      parts.push(current);
      current = "";
      size = 0;
    }
    current += ch;
    size += octets;
  }
  parts.push(current);
  return parts.join(`${CRLF} `);
}

export function bookingCalendar(booking: BookingDetail, now: Date): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Gearroom//Bookings//EN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:booking-${booking.id}@gearroom`,
    `DTSTAMP:${formatIcsDate(now)}`,
    `DTSTART:${formatIcsDate(new Date(booking.startsAt))}`,
    `DTEND:${formatIcsDate(new Date(booking.endsAt))}`,
    `SUMMARY:${escapeText(booking.equipmentName)}`,
    ...(booking.note ? [`DESCRIPTION:${escapeText(booking.note)}`] : []),
    "STATUS:CONFIRMED",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(foldLine).join(CRLF) + CRLF;
}
