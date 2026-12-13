import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../../src/db/connection.js";
import { BookingRepository } from "../../src/repositories/bookings.js";
import { EquipmentRepository } from "../../src/repositories/equipment.js";
import { SessionRepository } from "../../src/repositories/sessions.js";
import { UserRepository } from "../../src/repositories/users.js";
import { memoryDb } from "../helpers/db.js";

let db: Db;
beforeEach(() => {
  db = memoryDb();
});
afterEach(() => db.close());

describe("UserRepository", () => {
  it("creates and finds users by email", () => {
    const users = new UserRepository(db);
    const created = users.create({ email: "a@example.test", name: "A", passwordHash: "hash" });
    expect(created.role).toBe("member");
    expect(users.findByEmail("a@example.test")?.passwordHash).toBe("hash");
    expect(users.findByEmail("missing@example.test")).toBeUndefined();
    expect(users.getById(created.id)).not.toHaveProperty("passwordHash");
  });

  it("enforces unique emails", () => {
    const users = new UserRepository(db);
    users.create({ email: "a@example.test", name: "A", passwordHash: "h" });
    expect(() => users.create({ email: "a@example.test", name: "B", passwordHash: "h" })).toThrow(/UNIQUE/);
  });

  it("counts admins and changes roles", () => {
    const users = new UserRepository(db);
    const a = users.create({ email: "a@example.test", name: "A", passwordHash: "h", role: "admin" });
    users.create({ email: "b@example.test", name: "B", passwordHash: "h" });
    expect(users.countAdmins()).toBe(1);
    users.setRole(a.id, "member");
    expect(users.countAdmins()).toBe(0);
  });
});

describe("SessionRepository", () => {
  it("finds live sessions and ignores expired ones", () => {
    const users = new UserRepository(db);
    const sessions = new SessionRepository(db);
    const user = users.create({ email: "a@example.test", name: "A", passwordHash: "h" });
    sessions.create("live", user.id, "csrf", new Date("2030-02-01T00:00:00Z"));
    sessions.create("old", user.id, "csrf", new Date("2030-01-01T00:00:00Z"));

    const now = new Date("2030-01-15T00:00:00Z");
    expect(sessions.find("live", now)?.userId).toBe(user.id);
    expect(sessions.find("old", now)).toBeUndefined();
    expect(sessions.deleteExpired(now)).toBe(1);
  });
});

describe("EquipmentRepository", () => {
  function seed() {
    const repo = new EquipmentRepository(db);
    repo.create({ name: "Projector", category: "AV", location: "Room 1", description: "HDMI" });
    repo.create({ name: "Camera", category: "Photo", location: "Studio", description: "100% manual" });
    const retired = repo.create({ name: "Old TV", category: "AV", location: "", description: "" });
    repo.setStatus(retired.id, "retired");
    return repo;
  }

  it("filters by category, status and search", () => {
    const repo = seed();
    expect(repo.list().map((e) => e.name)).toEqual(["Old TV", "Projector", "Camera"]);
    expect(repo.list({ category: "AV", status: "active" }).map((e) => e.name)).toEqual(["Projector"]);
    expect(repo.list({ search: "proj" }).map((e) => e.name)).toEqual(["Projector"]);
  });

  it("treats LIKE wildcards in search literally", () => {
    const repo = seed();
    expect(repo.list({ search: "100%" }).map((e) => e.name)).toEqual(["Camera"]);
    expect(repo.list({ search: "%" }).map((e) => e.name)).toEqual(["Camera"]);
    expect(repo.list({ search: "_" })).toEqual([]);
  });

  it("matches the location too, with the other filters", () => {
    const repo = seed();
    repo.create({ name: "Tripod", category: "Photo", location: "Bench_3 (Studio)", description: "" });
    expect(repo.list({ search: "studio" }).map((e) => e.name)).toEqual(["Camera", "Tripod"]);
    expect(repo.list({ search: "room 1", status: "active" }).map((e) => e.name)).toEqual(["Projector"]);
    expect(repo.list({ search: "Bench_3" }).map((e) => e.name)).toEqual(["Tripod"]);
    expect(repo.list({ search: "Bench%" })).toEqual([]);
    expect(repo.list({ search: "studio", category: "AV" })).toEqual([]);
  });

  it("matches the location case-insensitively and takes backslashes literally", () => {
    const repo = seed();
    repo.create({ name: "Stand", category: "Photo", location: "Rack\\2", description: "" });
    expect(repo.list({ search: "STUDIO" }).map((e) => e.name)).toEqual(["Camera"]);
    expect(repo.list({ search: "k\\2" }).map((e) => e.name)).toEqual(["Stand"]);
    expect(repo.list({ search: "Rack\\%" })).toEqual([]);
  });

  it("lists distinct categories", () => {
    expect(seed().categories()).toEqual(["AV", "Photo"]);
  });

  it("updates fields", () => {
    const repo = seed();
    const first = repo.list()[1] as { id: number };
    const updated = repo.update(first.id, { name: "Projector B", category: "AV", location: "Room 3", description: "" });
    expect(updated).toMatchObject({ name: "Projector B", location: "Room 3" });
  });
});

describe("BookingRepository", () => {
  function setup() {
    const user = new UserRepository(db).create({ email: "a@example.test", name: "A", passwordHash: "h" });
    const equipment = new EquipmentRepository(db).create({ name: "E", category: "C", location: "", description: "" });
    const bookings = new BookingRepository(db);
    const book = (startsAt: string, endsAt: string) =>
      bookings.create({ equipmentId: equipment.id, userId: user.id, startsAt, endsAt, note: "" });
    return { user, equipment, bookings, book };
  }

  it("finds overlapping confirmed bookings only", () => {
    const { equipment, bookings, book } = setup();
    book("2030-01-15T10:00:00.000Z", "2030-01-15T11:00:00.000Z");
    const cancelled = book("2030-01-15T12:00:00.000Z", "2030-01-15T13:00:00.000Z");
    bookings.cancel(cancelled.id);

    const overlaps = (a: string, b: string) => bookings.findOverlapping(equipment.id, a, b).length;
    expect(overlaps("2030-01-15T10:30:00.000Z", "2030-01-15T11:30:00.000Z")).toBe(1);
    expect(overlaps("2030-01-15T09:00:00.000Z", "2030-01-15T10:30:00.000Z")).toBe(1);
    expect(overlaps("2030-01-15T11:00:00.000Z", "2030-01-15T12:00:00.000Z")).toBe(0);
    expect(overlaps("2030-01-15T09:00:00.000Z", "2030-01-15T10:00:00.000Z")).toBe(0);
    expect(overlaps("2030-01-15T12:00:00.000Z", "2030-01-15T13:00:00.000Z")).toBe(0);
  });

  it("lists with detail and filters", () => {
    const { user, bookings, book } = setup();
    book("2030-01-15T10:00:00.000Z", "2030-01-15T11:00:00.000Z");
    book("2030-01-16T10:00:00.000Z", "2030-01-16T11:00:00.000Z");
    const all = bookings.list({ userId: user.id });
    expect(all.map((b) => b.startsAt)).toEqual(["2030-01-15T10:00:00.000Z", "2030-01-16T10:00:00.000Z"]);
    expect(all[0]).toMatchObject({ equipmentName: "E", userName: "A" });
    expect(bookings.list({ from: "2030-01-15T12:00:00.000Z" })).toHaveLength(1);
  });

  it("cancels once and records the time", () => {
    const { bookings, book } = setup();
    const created = book("2030-01-15T10:00:00.000Z", "2030-01-15T11:00:00.000Z");
    const cancelled = bookings.cancel(created.id);
    expect(cancelled?.status).toBe("cancelled");
    expect(cancelled?.cancelledAt).toBeTruthy();
  });

  it("cancels upcoming bookings for a piece of equipment", () => {
    const { equipment, bookings, book } = setup();
    book("2030-01-14T10:00:00.000Z", "2030-01-14T11:00:00.000Z");
    book("2030-01-16T10:00:00.000Z", "2030-01-16T11:00:00.000Z");
    expect(bookings.cancelUpcomingForEquipment(equipment.id, "2030-01-15T00:00:00.000Z")).toBe(1);
  });
});
