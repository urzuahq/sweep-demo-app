import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createEquipment, createTestApp, setupUsers, type SignedIn, type TestContext } from "../helpers/app.js";

let ctx: TestContext;
let admin: SignedIn;
let alice: SignedIn;
let bob: SignedIn;
let equipmentId: number;

beforeEach(async () => {
  ctx = await createTestApp();
  ({ admin, alice, bob } = await setupUsers(ctx));
  equipmentId = await createEquipment(ctx, admin.cookie);
});
afterEach(() => ctx.close());

const book = (cookie: string, startsAt: string, endsAt: string, extra: object = {}) =>
  ctx.app.inject({
    method: "POST",
    url: "/api/bookings",
    headers: { cookie },
    payload: { equipmentId, startsAt, endsAt, ...extra },
  });

describe("POST /api/bookings", () => {
  it("creates a booking for the signed-in user", async () => {
    const response = await book(alice.cookie, "2030-01-15T10:00:00Z", "2030-01-15T11:00:00Z", { note: "Demo" });
    expect(response.statusCode).toBe(201);
    expect(response.json().booking).toMatchObject({
      equipmentId,
      userId: alice.userId,
      startsAt: "2030-01-15T10:00:00.000Z",
      endsAt: "2030-01-15T11:00:00.000Z",
      status: "confirmed",
      note: "Demo",
    });
  });

  it("requires sign-in", async () => {
    const response = await ctx.app.inject({ method: "POST", url: "/api/bookings", payload: {} });
    expect(response.statusCode).toBe(401);
  });

  it("reports slot problems per field", async () => {
    const response = await book(alice.cookie, "2030-01-15T08:00:00Z", "2030-01-15T08:15:00Z");
    expect(response.statusCode).toBe(400);
    expect(response.json().error.fields.startsAt).toMatch(/future/);
    expect(response.json().error.fields.endsAt).toMatch(/boundary/);
  });

  it("returns 409 for an overlap", async () => {
    await book(alice.cookie, "2030-01-15T10:00:00Z", "2030-01-15T11:00:00Z");
    const response = await book(bob.cookie, "2030-01-15T10:30:00Z", "2030-01-15T11:30:00Z");
    expect(response.statusCode).toBe(409);
    expect(response.json().error.fields.startsAt).toBe("Slot is already taken");
  });

  it("returns 404 for unknown equipment", async () => {
    const response = await ctx.app.inject({
      method: "POST",
      url: "/api/bookings",
      headers: { cookie: alice.cookie },
      payload: { equipmentId: 999, startsAt: "2030-01-15T10:00:00Z", endsAt: "2030-01-15T11:00:00Z" },
    });
    expect(response.statusCode).toBe(404);
  });
});

describe("listing and viewing", () => {
  it("lists only the caller's bookings", async () => {
    await book(alice.cookie, "2030-01-15T10:00:00Z", "2030-01-15T11:00:00Z");
    await book(bob.cookie, "2030-01-15T12:00:00Z", "2030-01-15T13:00:00Z");
    const mine = await ctx.app.inject({ method: "GET", url: "/api/bookings?scope=all", headers: { cookie: alice.cookie } });
    expect(mine.json().bookings).toHaveLength(1);
    expect(mine.json().bookings[0]).toMatchObject({ equipmentName: "Projector A", userName: "Alice Member" });
  });

  it("hides cancelled bookings from the default upcoming view", async () => {
    const created = await book(alice.cookie, "2030-01-15T10:00:00Z", "2030-01-15T11:00:00Z");
    await ctx.app.inject({ method: "DELETE", url: `/api/bookings/${created.json().booking.id}`, headers: { cookie: alice.cookie } });
    const upcoming = await ctx.app.inject({ method: "GET", url: "/api/bookings", headers: { cookie: alice.cookie } });
    expect(upcoming.json().bookings).toEqual([]);
    const all = await ctx.app.inject({ method: "GET", url: "/api/bookings?scope=all", headers: { cookie: alice.cookie } });
    expect(all.json().bookings).toHaveLength(1);
  });

  it("lets admins list everything and members not", async () => {
    await book(alice.cookie, "2030-01-15T10:00:00Z", "2030-01-15T11:00:00Z");
    await book(bob.cookie, "2030-01-15T12:00:00Z", "2030-01-15T13:00:00Z");
    const all = await ctx.app.inject({ method: "GET", url: "/api/bookings/all?scope=all", headers: { cookie: admin.cookie } });
    expect(all.json().bookings).toHaveLength(2);
    const denied = await ctx.app.inject({ method: "GET", url: "/api/bookings/all", headers: { cookie: alice.cookie } });
    expect(denied.statusCode).toBe(403);
  });

  it("hides other people's bookings", async () => {
    const created = await book(alice.cookie, "2030-01-15T10:00:00Z", "2030-01-15T11:00:00Z");
    const id = created.json().booking.id;
    const asBob = await ctx.app.inject({ method: "GET", url: `/api/bookings/${id}`, headers: { cookie: bob.cookie } });
    expect(asBob.statusCode).toBe(403);
    const asAdmin = await ctx.app.inject({ method: "GET", url: `/api/bookings/${id}`, headers: { cookie: admin.cookie } });
    expect(asAdmin.statusCode).toBe(200);
  });

  it("exposes the schedule without personal details", async () => {
    await book(alice.cookie, "2030-01-15T10:00:00Z", "2030-01-15T11:00:00Z");
    const response = await ctx.app.inject({
      method: "GET",
      url: `/api/equipment/${equipmentId}/schedule`,
      headers: { cookie: bob.cookie },
    });
    expect(response.json().bookings).toEqual([
      { id: expect.any(Number), startsAt: "2030-01-15T10:00:00.000Z", endsAt: "2030-01-15T11:00:00.000Z" },
    ]);
  });
});

describe("PATCH /api/bookings/:id", () => {
  const patch = (cookie: string, id: number, payload: object) =>
    ctx.app.inject({ method: "PATCH", url: `/api/bookings/${id}`, headers: { cookie }, payload });
  const noteOf = async (id: number): Promise<string> =>
    (await ctx.app.inject({ method: "GET", url: `/api/bookings/${id}`, headers: { cookie: admin.cookie } })).json().booking.note;

  it("updates the note and nothing else", async () => {
    const created = (await book(alice.cookie, "2030-01-15T10:00:00Z", "2030-01-15T11:00:00Z", { note: "Demo" })).json().booking;
    const response = await patch(alice.cookie, created.id, { note: "  Client demo, room 2  ", startsAt: "2030-01-15T12:00:00Z" });
    expect(response.statusCode).toBe(200);
    expect(response.json().booking).toEqual({ ...created, note: "Client demo, room 2" });

    const cleared = await patch(alice.cookie, created.id, { note: "" });
    expect(cleared.json().booking.note).toBe("");
  });

  it("validates the note and leaves it unchanged on errors", async () => {
    const created = (await book(alice.cookie, "2030-01-15T10:00:00Z", "2030-01-15T11:00:00Z", { note: "Demo" })).json().booking;
    const missing = await patch(alice.cookie, created.id, {});
    expect(missing.statusCode).toBe(400);
    expect(missing.json().error.fields.note).toBe("Note is required");
    for (const note of [null, 5]) {
      const wrongType = await patch(alice.cookie, created.id, { note });
      expect(wrongType.statusCode).toBe(400);
      expect(wrongType.json().error.fields.note).toBeTruthy();
    }
    const long = await patch(alice.cookie, created.id, { note: "x".repeat(281) });
    expect(long.statusCode).toBe(400);
    expect(long.json().error.fields.note).toMatch(/280/);
    expect(await noteOf(created.id)).toBe("Demo");

    const padded = await patch(alice.cookie, created.id, { note: `  ${"x".repeat(280)}  ` });
    expect(padded.statusCode).toBe(200);
    expect(padded.json().booking.note).toBe("x".repeat(280));
    const blank = await patch(alice.cookie, created.id, { note: "   " });
    expect(blank.json().booking.note).toBe("");
  });

  it("lets only the owner or an admin change it", async () => {
    const created = (await book(alice.cookie, "2030-01-15T10:00:00Z", "2030-01-15T11:00:00Z", { note: "Demo" })).json().booking;
    const asBob = await patch(bob.cookie, created.id, { note: "mine now" });
    expect(asBob.statusCode).toBe(403);
    expect(await noteOf(created.id)).toBe("Demo");
    expect((await patch(admin.cookie, created.id, { note: "Moved to room 3" })).statusCode).toBe(200);
    const anonymous = await ctx.app.inject({ method: "PATCH", url: `/api/bookings/${created.id}`, payload: { note: "x" } });
    expect(anonymous.statusCode).toBe(401);
    expect((await patch(alice.cookie, 999, { note: "x" })).statusCode).toBe(404);

    const view = await ctx.app.inject({ method: "GET", url: `/api/bookings/${created.id}`, headers: { cookie: alice.cookie } });
    expect(view.json().booking.note).toBe("Moved to room 3");
  });

  it("refuses cancelled bookings and leaves them unchanged", async () => {
    const created = (await book(alice.cookie, "2030-01-16T10:00:00Z", "2030-01-16T11:00:00Z", { note: "Demo" })).json().booking;
    await ctx.app.inject({ method: "DELETE", url: `/api/bookings/${created.id}`, headers: { cookie: alice.cookie } });
    const response = await patch(alice.cookie, created.id, { note: "x" });
    expect(response.statusCode).toBe(409);
    expect(response.json().error.message).toMatch(/Cancelled/);
    expect(await noteOf(created.id)).toBe("Demo");
  });

  it("refuses bookings from their exact start time", async () => {
    const created = (await book(alice.cookie, "2030-01-15T10:00:00Z", "2030-01-15T11:00:00Z", { note: "Demo" })).json().booking;
    ctx.clock.now = new Date("2030-01-15T09:59:59Z");
    expect((await patch(alice.cookie, created.id, { note: "Early" })).statusCode).toBe(200);

    ctx.clock.now = new Date("2030-01-15T10:00:00Z");
    const atStart = await patch(alice.cookie, created.id, { note: "x" });
    expect(atStart.statusCode).toBe(409);
    expect(atStart.json().error.message).toMatch(/started/);
    ctx.clock.now = new Date("2030-01-15T10:30:00Z");
    expect((await patch(admin.cookie, created.id, { note: "x" })).statusCode).toBe(409);
    expect(await noteOf(created.id)).toBe("Early");
  });
});

describe("DELETE /api/bookings/:id", () => {
  it("cancels the caller's booking", async () => {
    const created = await book(alice.cookie, "2030-01-15T10:00:00Z", "2030-01-15T11:00:00Z");
    const id = created.json().booking.id;
    const response = await ctx.app.inject({ method: "DELETE", url: `/api/bookings/${id}`, headers: { cookie: alice.cookie } });
    expect(response.statusCode).toBe(200);
    expect(response.json().booking.status).toBe("cancelled");

    const again = await ctx.app.inject({ method: "DELETE", url: `/api/bookings/${id}`, headers: { cookie: alice.cookie } });
    expect(again.statusCode).toBe(409);
  });

  it("forbids cancelling someone else's booking", async () => {
    const created = await book(alice.cookie, "2030-01-15T10:00:00Z", "2030-01-15T11:00:00Z");
    const response = await ctx.app.inject({
      method: "DELETE",
      url: `/api/bookings/${created.json().booking.id}`,
      headers: { cookie: bob.cookie },
    });
    expect(response.statusCode).toBe(403);
  });

  it("lets admins cancel on behalf of others", async () => {
    const created = await book(alice.cookie, "2030-01-15T10:00:00Z", "2030-01-15T11:00:00Z");
    const response = await ctx.app.inject({
      method: "DELETE",
      url: `/api/bookings/${created.json().booking.id}`,
      headers: { cookie: admin.cookie },
    });
    expect(response.statusCode).toBe(200);
  });

  it("returns 404 for unknown bookings", async () => {
    const response = await ctx.app.inject({ method: "DELETE", url: "/api/bookings/999", headers: { cookie: alice.cookie } });
    expect(response.statusCode).toBe(404);
  });

  it("retiring equipment cancels upcoming bookings", async () => {
    await book(alice.cookie, "2030-01-15T10:00:00Z", "2030-01-15T11:00:00Z");
    const retired = await ctx.app.inject({ method: "POST", url: `/api/equipment/${equipmentId}/retire`, headers: { cookie: admin.cookie } });
    expect(retired.json().cancelledBookings).toBe(1);
    const mine = await ctx.app.inject({ method: "GET", url: "/api/bookings?scope=all", headers: { cookie: alice.cookie } });
    expect(mine.json().bookings[0].status).toBe("cancelled");
  });
});
