import { describe, expect, it } from "vitest";
import {
  addHours,
  formatDateTime,
  isOnSlotBoundary,
  minutesBetween,
  parseInputValue,
  parseInstant,
} from "../../src/util/time.js";

describe("parseInstant", () => {
  it("accepts ISO instants with a zone", () => {
    expect(parseInstant("2030-01-15T09:30:00Z")?.toISOString()).toBe("2030-01-15T09:30:00.000Z");
    expect(parseInstant("2030-01-15T10:30:00+01:00")?.toISOString()).toBe("2030-01-15T09:30:00.000Z");
  });

  it("rejects values without a zone and garbage", () => {
    expect(parseInstant("2030-01-15T09:30:00")).toBeNull();
    expect(parseInstant("tomorrow")).toBeNull();
    expect(parseInstant("2030-13-45T09:30:00Z")).toBeNull();
  });
});

describe("parseInputValue", () => {
  it("reads datetime-local values as UTC", () => {
    expect(parseInputValue("2030-01-15T09:30")?.toISOString()).toBe("2030-01-15T09:30:00.000Z");
  });

  it("rejects other shapes", () => {
    expect(parseInputValue("2030-01-15 09:30")).toBeNull();
    expect(parseInputValue("")).toBeNull();
  });
});

describe("slot helpers", () => {
  it("detects half-hour boundaries", () => {
    expect(isOnSlotBoundary(new Date("2030-01-15T09:00:00Z"))).toBe(true);
    expect(isOnSlotBoundary(new Date("2030-01-15T09:30:00Z"))).toBe(true);
    expect(isOnSlotBoundary(new Date("2030-01-15T09:15:00Z"))).toBe(false);
    expect(isOnSlotBoundary(new Date("2030-01-15T09:30:05Z"))).toBe(false);
  });

  it("computes durations and offsets", () => {
    const start = new Date("2030-01-15T09:00:00Z");
    expect(minutesBetween(start, addHours(start, 2))).toBe(120);
  });
});

describe("formatting", () => {
  it("formats in UTC", () => {
    expect(formatDateTime("2030-01-05T07:05:00.000Z")).toBe("2030-01-05 07:05 UTC");
  });

});
