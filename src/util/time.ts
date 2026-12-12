export const SLOT_MINUTES = 30;
const MS_PER_MINUTE = 60_000;

export function parseInstant(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function toIso(date: Date): string {
  return date.toISOString();
}

export function minutesBetween(start: Date, end: Date): number {
  return (end.getTime() - start.getTime()) / MS_PER_MINUTE;
}

export function isOnSlotBoundary(date: Date): boolean {
  return date.getUTCMinutes() % SLOT_MINUTES === 0 && date.getUTCSeconds() === 0 && date.getUTCMilliseconds() === 0;
}

export function addHours(date: Date, hours: number): Date {
  return new Date(date.getTime() + hours * 60 * MS_PER_MINUTE);
}

/** Formats an ISO instant for display, always in UTC so output is stable across servers. */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} UTC`;
}

/** Parses the value of a datetime-local input, which carries no zone; it is read as UTC. */
export function parseInputValue(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  return parseInstant(`${value}:00Z`);
}
