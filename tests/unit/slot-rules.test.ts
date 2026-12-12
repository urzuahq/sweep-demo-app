import { describe, expect, it } from "vitest";
import { MAX_ADVANCE_DAYS, validateSlot } from "../../src/services/bookings.js";

const now = new Date("2030-01-15T09:00:00Z");
const at = (iso: string) => new Date(iso);

describe("validateSlot", () => {
  it("accepts a normal slot", () => {
    expect(validateSlot(at("2030-01-15T10:00:00Z"), at("2030-01-15T11:30:00Z"), now)).toEqual({});
  });

  it("rejects starts in the past or now", () => {
    expect(validateSlot(at("2030-01-15T08:00:00Z"), at("2030-01-15T09:30:00Z"), now).startsAt).toMatch(/future/);
    expect(validateSlot(now, at("2030-01-15T10:00:00Z"), now).startsAt).toMatch(/future/);
  });

  it("rejects starts too far ahead", () => {
    const start = new Date(now.getTime() + (MAX_ADVANCE_DAYS + 1) * 24 * 3_600_000);
    const end = new Date(start.getTime() + 3_600_000);
    expect(validateSlot(start, end, now).startsAt).toMatch(/at most 60 days/);
  });

  it("requires half-hour boundaries", () => {
    const errors = validateSlot(at("2030-01-15T10:10:00Z"), at("2030-01-15T11:20:00Z"), now);
    expect(errors.startsAt).toMatch(/boundary/);
    expect(errors.endsAt).toMatch(/boundary/);
  });

  it("enforces minimum and maximum duration", () => {
    expect(validateSlot(at("2030-01-15T10:00:00Z"), at("2030-01-15T10:00:00Z"), now).endsAt).toMatch(/at least 30/);
    expect(validateSlot(at("2030-01-15T10:00:00Z"), at("2030-01-15T09:30:00Z"), now).endsAt).toMatch(/at least 30/);
    expect(validateSlot(at("2030-01-15T10:00:00Z"), at("2030-01-15T18:30:00Z"), now).endsAt).toMatch(/at most 8 hours/);
    expect(validateSlot(at("2030-01-15T10:00:00Z"), at("2030-01-15T18:00:00Z"), now)).toEqual({});
  });
});
