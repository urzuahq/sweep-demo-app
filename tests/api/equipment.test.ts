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

const call = (method: "GET" | "POST" | "PUT", url: string, cookie?: string, payload?: object) =>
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

  it("retires and restores", async () => {
    const id = await createEquipment(ctx, admin.cookie);
    const retired = await call("POST", `/api/equipment/${id}/retire`, admin.cookie);
    expect(retired.json().equipment.status).toBe("retired");
    expect((await call("POST", `/api/equipment/${id}/retire`, admin.cookie)).statusCode).toBe(409);
    expect((await call("POST", `/api/equipment/${id}/restore`, admin.cookie)).json().equipment.status).toBe("active");
  });
});
