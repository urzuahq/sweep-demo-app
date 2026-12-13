import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createServices, type Services } from "../../src/container.js";
import type { Db } from "../../src/db/connection.js";
import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError, ValidationError } from "../../src/errors.js";
import { MAX_ACTIVE_BOOKINGS_PER_USER } from "../../src/services/bookings.js";
import type { User } from "../../src/types.js";
import { memoryDb } from "../helpers/db.js";

let db: Db;
let services: Services;
let clock: Date;
let admin: User;
let alice: User;
let bob: User;
let equipmentId: number;

const slot = (startsAt: string, endsAt: string, id = equipmentId) => ({
  equipmentId: id,
  startsAt: new Date(startsAt),
  endsAt: new Date(endsAt),
  note: "",
});

beforeEach(async () => {
  db = memoryDb();
  clock = new Date("2030-01-15T09:00:00Z");
  services = createServices(db, { sessionTtlHours: 1 }, () => clock);
  admin = await services.auth.register({ name: "Ada", email: "ada@example.test", password: "0123456789" });
  alice = await services.auth.register({ name: "Alice", email: "alice@example.test", password: "0123456789" });
  bob = await services.auth.register({ name: "Bob", email: "bob@example.test", password: "0123456789" });
  equipmentId = services.equipment.create({ name: "Projector", category: "AV", location: "", description: "" }).id;
});
afterEach(() => db.close());

describe("AuthService", () => {
  it("makes the first account an admin and later ones members", () => {
    expect([admin.role, alice.role, bob.role]).toEqual(["admin", "member", "member"]);
  });

  it("rejects duplicate emails", async () => {
    await expect(services.auth.register({ name: "X", email: "alice@example.test", password: "0123456789" })).rejects.toBeInstanceOf(
      ConflictError,
    );
  });

  it("logs in with the right password and resolves the session", async () => {
    const { user, session } = await services.auth.login("alice@example.test", "0123456789");
    expect(user.id).toBe(alice.id);
    expect(user).not.toHaveProperty("passwordHash");
    expect(services.auth.resolveSession(session.token)?.user.id).toBe(alice.id);
  });

  it("gives the same error for unknown emails and wrong passwords", async () => {
    await expect(services.auth.login("alice@example.test", "wrong password")).rejects.toThrow("Incorrect email or password");
    await expect(services.auth.login("nobody@example.test", "0123456789")).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("expires sessions and supports logout", async () => {
    const { session } = await services.auth.login("alice@example.test", "0123456789");
    clock = new Date("2030-01-15T09:59:00Z");
    expect(services.auth.resolveSession(session.token)).toBeDefined();
    clock = new Date("2030-01-15T10:01:00Z");
    expect(services.auth.resolveSession(session.token)).toBeUndefined();

    clock = new Date("2030-01-15T09:00:00Z");
    const fresh = services.auth.startSession(alice.id);
    services.auth.logout(fresh.token);
    expect(services.auth.resolveSession(fresh.token)).toBeUndefined();
  });
});

describe("BookingService", () => {
  it("creates a booking and lists it", () => {
    const booking = services.bookings.create(alice, slot("2030-01-15T10:00:00Z", "2030-01-15T11:00:00Z"));
    expect(booking).toMatchObject({ userId: alice.id, status: "confirmed" });
    expect(services.bookings.listForUser(alice)).toHaveLength(1);
    expect(services.bookings.listForUser(bob)).toHaveLength(0);
  });

  it("rejects overlapping bookings but allows back-to-back ones", () => {
    services.bookings.create(alice, slot("2030-01-15T10:00:00Z", "2030-01-15T11:00:00Z"));
    expect(() => services.bookings.create(bob, slot("2030-01-15T10:30:00Z", "2030-01-15T11:30:00Z"))).toThrow(ConflictError);
    expect(() => services.bookings.create(bob, slot("2030-01-15T11:00:00Z", "2030-01-15T12:00:00Z"))).not.toThrow();
  });

  it("frees the slot after a cancellation", () => {
    const booking = services.bookings.create(alice, slot("2030-01-15T10:00:00Z", "2030-01-15T11:00:00Z"));
    services.bookings.cancel(alice, booking.id);
    expect(() => services.bookings.create(bob, slot("2030-01-15T10:00:00Z", "2030-01-15T11:00:00Z"))).not.toThrow();
  });

  it("validates the slot and the equipment", () => {
    expect(() => services.bookings.create(alice, slot("2030-01-15T08:00:00Z", "2030-01-15T09:30:00Z"))).toThrow(ValidationError);
    expect(() => services.bookings.create(alice, slot("2030-01-15T10:00:00Z", "2030-01-15T11:00:00Z", 999))).toThrow(NotFoundError);
  });

  it("refuses retired equipment", () => {
    services.equipment.retire(equipmentId);
    expect(() => services.bookings.create(alice, slot("2030-01-15T10:00:00Z", "2030-01-15T11:00:00Z"))).toThrow(/retired/);
  });

  it("caps upcoming bookings per user", () => {
    for (let i = 0; i < MAX_ACTIVE_BOOKINGS_PER_USER; i++) {
      const day = String(16 + i).padStart(2, "0");
      services.bookings.create(alice, slot(`2030-01-${day}T10:00:00Z`, `2030-01-${day}T11:00:00Z`));
    }
    expect(() => services.bookings.create(alice, slot("2030-02-10T10:00:00Z", "2030-02-10T11:00:00Z"))).toThrow(/at most/);
  });

  it("only lets owners and admins cancel or view", () => {
    const booking = services.bookings.create(alice, slot("2030-01-15T10:00:00Z", "2030-01-15T11:00:00Z"));
    expect(() => services.bookings.cancel(bob, booking.id)).toThrow(ForbiddenError);
    expect(() => services.bookings.get(bob, booking.id)).toThrow(ForbiddenError);
    expect(services.bookings.get(admin, booking.id).userName).toBe("Alice");
    expect(services.bookings.cancel(admin, booking.id).status).toBe("cancelled");
    expect(() => services.bookings.cancel(alice, booking.id)).toThrow(/already cancelled/);
  });

  it("does not cancel bookings that have started", () => {
    const booking = services.bookings.create(alice, slot("2030-01-15T10:00:00Z", "2030-01-15T11:00:00Z"));
    clock = new Date("2030-01-15T10:00:00Z");
    expect(() => services.bookings.cancel(alice, booking.id)).toThrow(/started/);
  });

  it("shows only upcoming confirmed bookings in the schedule", () => {
    const past = services.bookings.create(alice, slot("2030-01-15T10:00:00Z", "2030-01-15T11:00:00Z"));
    const cancelled = services.bookings.create(alice, slot("2030-01-16T10:00:00Z", "2030-01-16T11:00:00Z"));
    services.bookings.create(bob, slot("2030-01-17T10:00:00Z", "2030-01-17T11:00:00Z"));
    services.bookings.cancel(alice, cancelled.id);
    clock = new Date("2030-01-15T12:00:00Z");
    const schedule = services.bookings.schedule(equipmentId);
    expect(schedule.map((b) => b.startsAt)).toEqual(["2030-01-17T10:00:00.000Z"]);
    expect(schedule.some((b) => b.id === past.id)).toBe(false);
  });
});

describe("maintenance windows", () => {
  const window = (startsAt: string, endsAt: string) => ({ startsAt: new Date(startsAt), endsAt: new Date(endsAt), reason: "" });

  it("blocks bookings that overlap a window but allows adjacent ones", () => {
    services.bookings.scheduleMaintenance(equipmentId, window("2030-01-16T08:00:00Z", "2030-01-16T12:00:00Z"));
    expect(() => services.bookings.create(alice, slot("2030-01-16T11:30:00Z", "2030-01-16T12:30:00Z"))).toThrow(/maintenance/);
    expect(() => services.bookings.create(alice, slot("2030-01-16T07:00:00Z", "2030-01-16T09:00:00Z"))).toThrow(ConflictError);
    expect(() => services.bookings.create(alice, slot("2030-01-16T12:00:00Z", "2030-01-16T13:00:00Z"))).not.toThrow();
    expect(() => services.bookings.create(bob, slot("2030-01-16T07:00:00Z", "2030-01-16T08:00:00Z"))).not.toThrow();
  });

  it("lists only windows that have not ended", () => {
    services.bookings.scheduleMaintenance(equipmentId, window("2030-01-15T10:00:00Z", "2030-01-15T11:00:00Z"));
    services.bookings.scheduleMaintenance(equipmentId, window("2030-01-17T10:00:00Z", "2030-01-17T11:00:00Z"));
    services.bookings.scheduleMaintenance(equipmentId, window("2030-01-15T10:30:00Z", "2030-01-15T11:30:00Z"));
    clock = new Date("2030-01-15T11:00:00Z");
    expect(services.bookings.maintenance(equipmentId).map((w) => w.startsAt)).toEqual([
      "2030-01-15T10:30:00.000Z",
      "2030-01-17T10:00:00.000Z",
    ]);
  });

  it("refuses windows over confirmed bookings only", () => {
    const booking = services.bookings.create(alice, slot("2030-01-16T10:00:00Z", "2030-01-16T11:00:00Z"));
    expect(() => services.bookings.scheduleMaintenance(equipmentId, window("2030-01-16T10:30:00Z", "2030-01-16T12:00:00Z"))).toThrow(ConflictError);
    expect(() => services.bookings.scheduleMaintenance(equipmentId, window("2030-01-16T09:00:00Z", "2030-01-16T10:00:00Z"))).not.toThrow();
    expect(() => services.bookings.scheduleMaintenance(equipmentId, window("2030-01-16T11:00:00Z", "2030-01-16T12:00:00Z"))).not.toThrow();
    services.bookings.cancel(alice, booking.id);
    expect(services.bookings.scheduleMaintenance(equipmentId, window("2030-01-16T10:30:00Z", "2030-01-16T12:00:00Z")).id).toBeGreaterThan(0);
  });
});

describe("maintenance window lookups", () => {
  const window = { startsAt: new Date("2030-01-16T08:00:00Z"), endsAt: new Date("2030-01-16T12:00:00Z"), reason: "" };

  it("reports unknown equipment and windows of other equipment as not found", () => {
    expect(() => services.bookings.maintenance(999)).toThrow(NotFoundError);
    expect(() => services.bookings.scheduleMaintenance(999, window)).toThrow(NotFoundError);
    const otherId = services.equipment.create({ name: "Camera", category: "Photo", location: "", description: "" }).id;
    const planned = services.bookings.scheduleMaintenance(equipmentId, window);
    expect(() => services.bookings.cancelMaintenance(otherId, planned.id)).toThrow(NotFoundError);
    expect(services.bookings.maintenance(equipmentId)).toHaveLength(1);
    services.bookings.cancelMaintenance(equipmentId, planned.id);
    expect(services.bookings.maintenance(equipmentId)).toEqual([]);
  });
});

describe("EquipmentService", () => {
  it("retiring cancels upcoming bookings", () => {
    services.bookings.create(alice, slot("2030-01-16T10:00:00Z", "2030-01-16T11:00:00Z"));
    const result = services.equipment.retire(equipmentId);
    expect(result.cancelledBookings).toBe(1);
    expect(result.equipment.status).toBe("retired");
    expect(services.bookings.listForUser(alice)[0]?.status).toBe("cancelled");
  });

  it("rejects redundant status changes", () => {
    expect(() => services.equipment.restore(equipmentId)).toThrow(ConflictError);
    services.equipment.retire(equipmentId);
    expect(() => services.equipment.retire(equipmentId)).toThrow(ConflictError);
    expect(services.equipment.restore(equipmentId).status).toBe("active");
  });

  it("throws for unknown ids", () => {
    expect(() => services.equipment.get(999)).toThrow(NotFoundError);
    expect(() => services.equipment.update(999, { name: "x", category: "y", location: "", description: "" })).toThrow(NotFoundError);
  });
});

describe("UserService", () => {
  it("promotes and demotes users", () => {
    expect(services.users.changeRole(admin, alice.id, "admin").role).toBe("admin");
    expect(services.users.changeRole(admin, alice.id, "member").role).toBe("member");
  });

  it("keeps at least one administrator", () => {
    expect(() => services.users.changeRole(admin, admin.id, "member")).toThrow(/administrator/);
  });

  it("signs the target out when their role changes", async () => {
    const { session } = await services.auth.login("alice@example.test", "0123456789");
    services.users.changeRole(admin, alice.id, "admin");
    expect(services.auth.resolveSession(session.token)).toBeUndefined();
  });

  it("reports unknown users", () => {
    expect(() => services.users.changeRole(admin, 999, "admin")).toThrow(NotFoundError);
  });
});
