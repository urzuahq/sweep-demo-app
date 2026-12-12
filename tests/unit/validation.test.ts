import { describe, expect, it } from "vitest";
import { ValidationError } from "../../src/errors.js";
import { bookingSchema, equipmentSchema, loginSchema, parse, registerSchema, roleSchema } from "../../src/validation.js";

function fieldsOf(fn: () => unknown): Record<string, string> {
  try {
    fn();
  } catch (error) {
    if (error instanceof ValidationError) return error.fields ?? {};
    throw error;
  }
  throw new Error("expected a ValidationError");
}

describe("registerSchema", () => {
  it("normalises email and trims the name", () => {
    const value = parse(registerSchema, { name: "  Sam  ", email: " Sam@Example.TEST ", password: "0123456789" });
    expect(value).toEqual({ name: "Sam", email: "sam@example.test", password: "0123456789" });
  });

  it("reports one message per field", () => {
    const fields = fieldsOf(() => parse(registerSchema, { name: "", email: "nope", password: "short" }));
    expect(fields).toEqual({
      name: "Name is required",
      email: "Enter a valid email address",
      password: "Password must be at least 10 characters",
    });
  });

  it("handles a missing body", () => {
    expect(Object.keys(fieldsOf(() => parse(registerSchema, undefined))).sort()).toEqual(["email", "name", "password"]);
  });
});

describe("loginSchema", () => {
  it("requires both fields", () => {
    expect(fieldsOf(() => parse(loginSchema, { email: "", password: "" }))).toEqual({
      email: "Email is required",
      password: "Password is required",
    });
  });
});

describe("equipmentSchema", () => {
  it("defaults optional fields", () => {
    expect(parse(equipmentSchema, { name: "Drill", category: "Tools" })).toEqual({
      name: "Drill",
      category: "Tools",
      location: "",
      description: "",
    });
  });

  it("limits lengths", () => {
    const fields = fieldsOf(() => parse(equipmentSchema, { name: "x".repeat(101), category: "Tools" }));
    expect(fields.name).toBe("Name must be at most 100 characters");
  });
});

describe("bookingSchema", () => {
  it("accepts ISO instants and datetime-local values", () => {
    const value = parse(bookingSchema, {
      equipmentId: "3",
      startsAt: "2030-01-15T10:00:00Z",
      endsAt: "2030-01-15T11:00",
    });
    expect(value.equipmentId).toBe(3);
    expect(value.startsAt.toISOString()).toBe("2030-01-15T10:00:00.000Z");
    expect(value.endsAt.toISOString()).toBe("2030-01-15T11:00:00.000Z");
    expect(value.note).toBe("");
  });

  it("flags bad dates and ids", () => {
    const fields = fieldsOf(() => parse(bookingSchema, { equipmentId: "", startsAt: "soon", endsAt: "" }));
    expect(fields.equipmentId).toBeDefined();
    expect(fields.startsAt).toBe("Start time is not a valid date and time");
    expect(fields.endsAt).toBe("End time is not a valid date and time");
  });
});

describe("roleSchema", () => {
  it("only allows known roles", () => {
    expect(parse(roleSchema, { role: "admin" }).role).toBe("admin");
    expect(fieldsOf(() => parse(roleSchema, { role: "root" })).role).toBe("Role must be member or admin");
  });
});
