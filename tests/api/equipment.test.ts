import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createEquipment, createTestApp, setupUsers, type SignedIn, type TestContext } from "../helpers/app.js";

let ctx: TestContext;
let admin: SignedIn;
let alice: SignedIn;

beforeEach(async () => {
  ctx = await createTestApp();
  ({ admin, alice } = await setupUsers(ctx));
});
afterEach(() => ctx.close());

const call = (method: "GET" | "POST" | "PUT" | "DELETE", url: string, cookie?: string, payload?: object) =>
  ctx.app.inject({ method, url, headers: cookie ? { cookie } : {}, payload });

describe("equipment API", () => {
  it("requires sign-in to list", async () => {
    expect((await call("GET", "/api/equipment")).statusCode).toBe(401);
  });

  it("lets admins create and members read", async () => {
    const created = await call("POST", "/api/equipment", admin.cookie, { name: "Projector", category: "AV", location: "Room 1" });
    expect(created.statusCode).toBe(201);
    const id = created.json().equipment.id;

    const list = await call("GET", "/api/equipment", alice.cookie);
    expect(list.json().equipment).toHaveLength(1);
    expect((await call("GET", `/api/equipment/${id}`, alice.cookie)).json().equipment.name).toBe("Projector");
  });

  it("forbids members from managing equipment", async () => {
    const payload = { name: "Drill", category: "Tools" };
    expect((await call("POST", "/api/equipment", alice.cookie, payload)).statusCode).toBe(403);
    const id = await createEquipment(ctx, admin.cookie);
    expect((await call("PUT", `/api/equipment/${id}`, alice.cookie, payload)).statusCode).toBe(403);
    expect((await call("POST", `/api/equipment/${id}/retire`, alice.cookie)).statusCode).toBe(403);
  });

  it("validates input", async () => {
    const response = await call("POST", "/api/equipment", admin.cookie, { name: "", category: "AV" });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.fields.name).toBe("Name is required");
  });

  it("filters by category and search, hiding retired items by default", async () => {
    await createEquipment(ctx, admin.cookie, "Projector A");
    await call("POST", "/api/equipment", admin.cookie, { name: "Camera", category: "Photo" });
    const retiredId = await createEquipment(ctx, admin.cookie, "Old projector");
    await call("POST", `/api/equipment/${retiredId}/retire`, admin.cookie);

    const names = async (query: string) =>
      (await call("GET", `/api/equipment${query}`, alice.cookie)).json().equipment.map((e: { name: string }) => e.name);
    expect(await names("")).toEqual(["Projector A", "Camera"]);
    expect(await names("?category=Photo")).toEqual(["Camera"]);
    expect(await names("?search=projector")).toEqual(["Projector A"]);
    expect(await names("?status=retired")).toEqual(["Old projector"]);
  });

  it("updates equipment", async () => {
    const id = await createEquipment(ctx, admin.cookie);
    const response = await call("PUT", `/api/equipment/${id}`, admin.cookie, { name: "Projector B", category: "AV" });
    expect(response.json().equipment).toMatchObject({ id, name: "Projector B" });
  });

  it("returns 404 for unknown ids and 400 for malformed ones", async () => {
    expect((await call("GET", "/api/equipment/999", alice.cookie)).statusCode).toBe(404);
    expect((await call("GET", "/api/equipment/abc", alice.cookie)).statusCode).toBe(400);
  });

  it("lets admins plan maintenance and members read it", async () => {
    const id = await createEquipment(ctx, admin.cookie);
    const window = { startsAt: "2030-01-16T08:00:00Z", endsAt: "2030-01-16T12:00:00Z", reason: "Lamp replacement" };

    expect((await call("POST", `/api/equipment/${id}/maintenance`, alice.cookie, window)).statusCode).toBe(403);
    const created = await call("POST", `/api/equipment/${id}/maintenance`, admin.cookie, window);
    expect(created.statusCode).toBe(201);
    expect(created.json().window).toMatchObject({
      equipmentId: id,
      startsAt: "2030-01-16T08:00:00.000Z",
      endsAt: "2030-01-16T12:00:00.000Z",
      reason: "Lamp replacement",
    });

    const list = await call("GET", `/api/equipment/${id}/maintenance`, alice.cookie);
    expect(list.json().windows).toHaveLength(1);

    const windowId = created.json().window.id;
    const remove = (cookie: string, url = `/api/equipment/${id}/maintenance/${windowId}`) =>
      ctx.app.inject({ method: "DELETE", url, headers: { cookie } });
    expect((await remove(alice.cookie)).statusCode).toBe(403);
    expect((await remove(admin.cookie, `/api/equipment/${id + 1}/maintenance/${windowId}`)).statusCode).toBe(404);
    expect((await remove(admin.cookie)).statusCode).toBe(204);
    expect((await call("GET", `/api/equipment/${id}/maintenance`, alice.cookie)).json().windows).toEqual([]);
  });

  it("validates maintenance windows", async () => {
    const id = await createEquipment(ctx, admin.cookie);
    const backwards = await call("POST", `/api/equipment/${id}/maintenance`, admin.cookie, {
      startsAt: "2030-01-16T12:00:00Z",
      endsAt: "2030-01-16T08:00:00Z",
    });
    expect(backwards.statusCode).toBe(400);
    expect(backwards.json().error.fields.endsAt).toMatch(/after/);
    const past = await call("POST", `/api/equipment/${id}/maintenance`, admin.cookie, {
      startsAt: "2030-01-14T08:00:00Z",
      endsAt: "2030-01-14T12:00:00Z",
    });
    expect(past.statusCode).toBe(400);
    expect((await call("POST", "/api/equipment/999/maintenance", admin.cookie, { startsAt: "2030-01-16T08:00:00Z", endsAt: "2030-01-16T09:00:00Z" })).statusCode).toBe(404);
  });

  it("refuses maintenance over confirmed bookings", async () => {
    const id = await createEquipment(ctx, admin.cookie);
    await ctx.app.inject({
      method: "POST",
      url: "/api/bookings",
      headers: { cookie: alice.cookie },
      payload: { equipmentId: id, startsAt: "2030-01-16T10:00:00Z", endsAt: "2030-01-16T11:00:00Z" },
    });
    const response = await call("POST", `/api/equipment/${id}/maintenance`, admin.cookie, {
      startsAt: "2030-01-16T08:00:00Z",
      endsAt: "2030-01-16T12:00:00Z",
    });
    expect(response.statusCode).toBe(409);
    expect(response.json().error.message).toMatch(/1 confirmed booking/);
    const after = await call("POST", `/api/equipment/${id}/maintenance`, admin.cookie, {
      startsAt: "2030-01-16T11:00:00Z",
      endsAt: "2030-01-16T12:00:00Z",
    });
    expect(after.statusCode).toBe(201);
    const before = await call("POST", `/api/equipment/${id}/maintenance`, admin.cookie, {
      startsAt: "2030-01-16T09:00:00Z",
      endsAt: "2030-01-16T10:00:00Z",
    });
    expect(before.statusCode).toBe(201);
  });

  it("checks maintenance times and reason length", async () => {
    const id = await createEquipment(ctx, admin.cookie);
    const plan = (body: object) => call("POST", `/api/equipment/${id}/maintenance`, admin.cookie, body);
    const empty = await plan({ startsAt: "2030-01-16T08:00:00Z", endsAt: "2030-01-16T08:00:00Z" });
    expect(empty.statusCode).toBe(400);
    expect(empty.json().error.fields.endsAt).toMatch(/after/);
    const endsNow = await plan({ startsAt: "2030-01-15T08:00:00Z", endsAt: "2030-01-15T09:00:00Z" });
    expect(endsNow.statusCode).toBe(400);
    expect(endsNow.json().error.fields.endsAt).toMatch(/future/);
    expect((await plan({ endsAt: "2030-01-16T09:00:00Z" })).statusCode).toBe(400);
    const long = await plan({ startsAt: "2030-01-16T08:00:00Z", endsAt: "2030-01-16T09:00:00Z", reason: "x".repeat(201) });
    expect(long.statusCode).toBe(400);
    expect(long.json().error.fields.reason).toBeDefined();
    const longest = await plan({ startsAt: "2030-01-16T08:00:00Z", endsAt: "2030-01-16T09:00:00Z", reason: "x".repeat(200) });
    expect(longest.statusCode).toBe(201);
    expect((await call("GET", `/api/equipment/${id}/maintenance`, alice.cookie)).json().windows).toHaveLength(1);
  });

  it("guards maintenance routes by sign-in, equipment and window", async () => {
    const id = await createEquipment(ctx, admin.cookie);
    const otherId = await createEquipment(ctx, admin.cookie, "Camera");
    const created = await call("POST", `/api/equipment/${id}/maintenance`, admin.cookie, {
      startsAt: "2030-01-16T08:00:00Z",
      endsAt: "2030-01-16T12:00:00Z",
    });
    const windowId = created.json().window.id;

    expect((await call("GET", `/api/equipment/${id}/maintenance`)).statusCode).toBe(401);
    expect((await call("GET", "/api/equipment/999/maintenance", alice.cookie)).statusCode).toBe(404);
    expect((await call("DELETE", `/api/equipment/${otherId}/maintenance/${windowId}`, admin.cookie)).statusCode).toBe(404);
    expect((await call("DELETE", `/api/equipment/999/maintenance/${windowId}`, admin.cookie)).statusCode).toBe(404);
    expect((await call("DELETE", `/api/equipment/${id}/maintenance/${windowId + 1}`, admin.cookie)).statusCode).toBe(404);
    const list = await call("GET", `/api/equipment/${id}/maintenance`, alice.cookie);
    expect(list.json()).toEqual({ windows: [expect.objectContaining({ id: windowId, equipmentId: id, reason: "" })] });
  });

  it("refuses bookings over a window but allows touching ones", async () => {
    const id = await createEquipment(ctx, admin.cookie);
    await call("POST", `/api/equipment/${id}/maintenance`, admin.cookie, {
      startsAt: "2030-01-16T10:00:00Z",
      endsAt: "2030-01-16T12:00:00Z",
    });
    const book = (startsAt: string, endsAt: string) => call("POST", "/api/bookings", alice.cookie, { equipmentId: id, startsAt, endsAt });
    const clash = await book("2030-01-16T11:00:00Z", "2030-01-16T13:00:00Z");
    expect(clash.statusCode).toBe(409);
    expect(clash.json().error.fields.startsAt).toBe("Equipment is under maintenance");
    expect((await book("2030-01-16T09:00:00Z", "2030-01-16T10:00:00Z")).statusCode).toBe(201);
    expect((await book("2030-01-16T12:00:00Z", "2030-01-16T13:00:00Z")).statusCode).toBe(201);
  });

  it("retires and restores", async () => {
    const id = await createEquipment(ctx, admin.cookie);
    const retired = await call("POST", `/api/equipment/${id}/retire`, admin.cookie);
    expect(retired.json().equipment.status).toBe("retired");
    expect((await call("POST", `/api/equipment/${id}/retire`, admin.cookie)).statusCode).toBe(409);
    expect((await call("POST", `/api/equipment/${id}/restore`, admin.cookie)).json().equipment.status).toBe("active");
  });
});
