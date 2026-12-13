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

describe("collect and return", () => {
  it("records collection and return for the owner", async () => {
    const id = (await book(alice.cookie, "2030-01-15T09:30:00Z", "2030-01-15T10:30:00Z")).json().booking.id;
    ctx.clock.now = new Date("2030-01-15T09:20:00Z");
    const post = (cookie: string, action: string) =>
      ctx.app.inject({ method: "POST", url: `/api/bookings/${id}/${action}`, headers: { cookie } });

    expect((await post(bob.cookie, "collect")).statusCode).toBe(403);
    const collected = await post(alice.cookie, "collect");
    expect(collected.statusCode).toBe(200);
    expect(collected.json().booking.collectedAt).toBe("2030-01-15T09:20:00.000Z");
    expect((await post(alice.cookie, "collect")).statusCode).toBe(409);

    expect((await post(bob.cookie, "return")).statusCode).toBe(403);
    const returned = await post(admin.cookie, "return");
    expect(returned.json().booking.returnedAt).toBe("2030-01-15T09:20:00.000Z");
    expect((await ctx.app.inject({ method: "POST", url: `/api/bookings/${id}/collect` })).statusCode).toBe(401);
  });

  it("refuses unknown bookings and steps out of order", async () => {
    const id = (await book(alice.cookie, "2030-01-15T09:30:00Z", "2030-01-15T10:30:00Z")).json().booking.id;
    const post = (path: string, cookie?: string) =>
      ctx.app.inject({ method: "POST", url: `/api/bookings/${path}`, headers: cookie ? { cookie } : {} });

    expect((await post("999/collect", alice.cookie)).statusCode).toBe(404);
    expect((await post("999/return", alice.cookie)).statusCode).toBe(404);
    expect((await post(`${id}/return`)).statusCode).toBe(401);
    expect((await post(`${id}/collect`, alice.cookie)).statusCode).toBe(409);
    const early = await post(`${id}/return`, alice.cookie);
    expect(early.statusCode).toBe(409);
    expect(early.json().error.message).toMatch(/not been collected/);

    ctx.clock.now = new Date("2030-01-15T09:15:00Z");
    expect((await post(`${id}/collect`, alice.cookie)).statusCode).toBe(200);
    const cancel = await ctx.app.inject({ method: "DELETE", url: `/api/bookings/${id}`, headers: { cookie: alice.cookie } });
    expect(cancel.statusCode).toBe(409);

    ctx.clock.now = new Date("2030-01-15T11:00:00Z");
    const upcoming = await ctx.app.inject({ method: "GET", url: "/api/bookings", headers: { cookie: alice.cookie } });
    expect(upcoming.json().bookings.map((b: { id: number }) => b.id)).toEqual([id]);
    expect((await post(`${id}/return`, alice.cookie)).statusCode).toBe(200);
    expect((await post(`${id}/return`, alice.cookie)).statusCode).toBe(409);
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
