import type { LightMyRequestResponse } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cookieFrom, createEquipment, createTestApp, setupUsers, type SignedIn, type TestContext } from "../helpers/app.js";

let ctx: TestContext;
let admin: SignedIn;
let alice: SignedIn;
let bob: SignedIn;
let equipmentId: number;

beforeEach(async () => {
  ctx = await createTestApp();
  ({ admin, alice, bob } = await setupUsers(ctx));
  equipmentId = await createEquipment(ctx, admin.cookie, "Projector <A>");
});
afterEach(() => ctx.close());

const get = (url: string, cookie?: string) => ctx.app.inject({ method: "GET", url, headers: cookie ? { cookie } : {} });

function csrfFrom(response: LightMyRequestResponse): string {
  const match = /name="_csrf" value="([^"]+)"/.exec(response.body);
  if (!match) throw new Error("no csrf token on page");
  return match[1] as string;
}

async function post(url: string, cookie: string, fields: Record<string, string>, csrf?: string) {
  const token = csrf ?? csrfFrom(await get("/equipment", cookie));
  return ctx.app.inject({
    method: "POST",
    url,
    headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
    payload: new URLSearchParams({ _csrf: token, ...fields }).toString(),
  });
}

describe("access control", () => {
  it("redirects anonymous visitors to the sign-in page", async () => {
    for (const url of ["/equipment", "/bookings", "/admin/equipment"]) {
      const response = await get(url);
      expect(response.statusCode).toBe(302);
      expect(response.headers.location).toBe("/login");
    }
  });

  it("keeps admin pages away from members", async () => {
    for (const url of ["/admin/equipment", "/admin/users", "/admin/bookings"]) {
      expect((await get(url, alice.cookie)).statusCode).toBe(403);
    }
    expect((await get("/admin/users", admin.cookie)).statusCode).toBe(200);
  });

  it("applies the admin check to percent-encoded paths", async () => {
    expect((await get("/%61dmin/users", alice.cookie)).statusCode).toBe(403);
    expect((await get("/%61dmin/equipment/new", alice.cookie)).statusCode).toBe(403);

    const post = await ctx.app.inject({
      method: "POST",
      url: `/%61dmin/equipment/${equipmentId}/retire`,
      headers: { cookie: alice.cookie, "content-type": "application/x-www-form-urlencoded" },
      payload: "_csrf=whatever",
    });
    expect(post.statusCode).toBe(403);
    expect((await ctx.services.equipment.get(equipmentId)).status).toBe("active");
  });

  it("redirects signed-in users away from the login page", async () => {
    expect((await get("/login", alice.cookie)).headers.location).toBe("/equipment");
  });

  it("rejects form posts without a valid token", async () => {
    const response = await ctx.app.inject({
      method: "POST",
      url: "/bookings/1/cancel",
      headers: { cookie: alice.cookie, "content-type": "application/x-www-form-urlencoded" },
      payload: "_csrf=wrong",
    });
    expect(response.statusCode).toBe(403);
    expect(response.body).toContain("form expired");
  });
});

describe("sign in and out", () => {
  it("shows a labelled login form", async () => {
    const response = await get("/login");
    expect(response.statusCode).toBe(200);
    expect(response.body).toContain('<html lang="en">');
    expect(response.body).toMatch(/<label for="f-email">Email/);
    expect(response.body).toMatch(/<label for="f-password">Password/);
    expect(response.body).toContain('<main id="main"');
    expect(response.body).toContain('<nav aria-label="Main">');
  });

  it("signs in through the form", async () => {
    const response = await ctx.app.inject({
      method: "POST",
      url: "/login",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: "email=alice%40example.test&password=correct+horse+battery",
    });
    expect(response.statusCode).toBe(302);
    expect(response.headers.location).toBe("/equipment");
    expect((await get("/equipment", cookieFrom(response))).statusCode).toBe(200);
  });

  it("re-renders the form with messages on failure", async () => {
    const response = await ctx.app.inject({
      method: "POST",
      url: "/login",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: "email=alice%40example.test&password=nope",
    });
    expect(response.statusCode).toBe(401);
    expect(response.body).toContain("Incorrect email or password");
    expect(response.body).toContain('value="alice@example.test"');
  });

  it("shows validation messages next to fields", async () => {
    const response = await ctx.app.inject({
      method: "POST",
      url: "/register",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: "name=&email=bad&password=short",
    });
    expect(response.statusCode).toBe(400);
    expect(response.body).toContain('aria-invalid="true"');
    expect(response.body).toContain('id="f-email-error"');
    expect(response.body).toContain("Enter a valid email address");
  });

  it("registers a new member and signs out", async () => {
    const register = await ctx.app.inject({
      method: "POST",
      url: "/register",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: "name=Casey&email=casey%40example.test&password=0123456789",
    });
    expect(register.statusCode).toBe(302);
    const cookie = cookieFrom(register);
    const out = await post("/logout", cookie, {});
    expect(out.headers.location).toBe("/login?notice=signedout");
    expect((await get("/equipment", cookie)).statusCode).toBe(302);
  });
});

describe("equipment pages", () => {
  it("lists equipment in a table and escapes names", async () => {
    const response = await get("/equipment", alice.cookie);
    expect(response.body).toContain("<table>");
    expect(response.body).toContain("Projector &lt;A&gt;");
    expect(response.body).not.toContain("Projector <A>");
  });

  it("filters by search term", async () => {
    expect((await get("/equipment?search=zzz", alice.cookie)).body).toContain("No equipment matches");
  });

  it("shows details with a booking form", async () => {
    const response = await get(`/equipment/${equipmentId}`, alice.cookie);
    expect(response.body).toContain('<label for="f-startsAt">Start (UTC)');
    expect(response.body).toContain("Nothing booked yet.");
  });

  it("shows who booked a slot only to admins and the owner", async () => {
    await ctx.services.bookings.create(
      { id: alice.userId, role: "member", email: "", name: "Alice Member", createdAt: "" },
      { equipmentId, startsAt: new Date("2030-01-15T10:00:00Z"), endsAt: new Date("2030-01-15T11:00:00Z"), note: "" },
    );
    const url = `/equipment/${equipmentId}`;
    const asBob = (await get(url, bob.cookie)).body;
    expect(asBob).not.toContain("Alice Member");
    expect(asBob).toContain("Another member");
    expect((await get(url, alice.cookie)).body).toContain("<td>You</td>");
    expect((await get(url, admin.cookie)).body).toContain("<td>Alice Member</td>");
  });

  it("renders a 404 page", async () => {
    const response = await get("/equipment/999", alice.cookie);
    expect(response.statusCode).toBe(404);
    expect(response.headers["content-type"]).toContain("text/html");
  });
});

describe("booking through the UI", () => {
  const form = (extra: Record<string, string> = {}) => ({
    equipmentId: String(equipmentId),
    startsAt: "2030-01-15T10:00",
    endsAt: "2030-01-15T11:00",
    note: "",
    ...extra,
  });

  it("books, lists and cancels", async () => {
    const created = await post("/bookings", alice.cookie, form());
    expect(created.statusCode).toBe(302);
    expect(created.headers.location).toBe("/bookings?notice=booked");

    const list = await get("/bookings?notice=booked", alice.cookie);
    expect(list.body).toContain("Booking confirmed.");
    expect(list.body).toContain("2030-01-15 10:00 UTC");

    const idMatch = /\/bookings\/(\d+)\/cancel/.exec(list.body);
    const cancelled = await post(`/bookings/${idMatch?.[1]}/cancel`, alice.cookie, {});
    expect(cancelled.headers.location).toBe("/bookings?notice=cancelled");
    expect((await get("/bookings", alice.cookie)).body).toContain("You have no bookings");
  });

  it("re-renders the equipment page with errors", async () => {
    const response = await post("/bookings", alice.cookie, form({ startsAt: "2030-01-15T08:00", endsAt: "2030-01-15T08:15" }));
    expect(response.statusCode).toBe(400);
    expect(response.body).toContain("Start time must be in the future");
    expect(response.body).toContain('value="2030-01-15T08:00"');
  });

  it("explains conflicts", async () => {
    await post("/bookings", alice.cookie, form());
    const response = await post("/bookings", admin.cookie, form({ startsAt: "2030-01-15T10:30", endsAt: "2030-01-15T11:30" }));
    expect(response.statusCode).toBe(409);
    expect(response.body).toContain("That time overlaps an existing booking");
  });
});

describe("collect and return through the UI", () => {
  const book = async (startsAt: string, endsAt: string) => {
    await post("/bookings", alice.cookie, { equipmentId: String(equipmentId), startsAt, endsAt, note: "" });
    ctx.clock.now = new Date("2030-01-15T09:20:00Z");
  };

  it("offers Collect in the window, then Return, with notices", async () => {
    await book("2030-01-15T09:30", "2030-01-15T10:30");
    await book("2030-01-15T12:00", "2030-01-15T13:00");
    const page = (await get("/bookings", alice.cookie)).body;
    expect(page.match(/\/collect"/g)).toHaveLength(1);
    expect(page).toContain('Collect<span class="visually-hidden"> Projector &lt;A&gt;</span>');

    const id = /\/bookings\/(\d+)\/collect/.exec(page)?.[1] as string;
    const collected = await post(`/bookings/${id}/collect`, alice.cookie, {});
    expect(collected.headers.location).toBe("/bookings?notice=collected");
    const after = (await get("/bookings?notice=collected", alice.cookie)).body;
    expect(after).toContain("Marked as collected.");
    expect(after).toContain('<span class="badge">collected</span>');
    expect(after).toContain('Return<span class="visually-hidden"> Projector &lt;A&gt;</span>');
    expect(after).not.toContain(`/bookings/${id}/cancel`);

    const returned = await post(`/bookings/${id}/return`, alice.cookie, {});
    expect(returned.headers.location).toBe("/bookings?notice=returned");
    const done = (await get("/bookings?notice=returned", alice.cookie)).body;
    expect(done).toContain("Marked as returned.");
    expect(done).toContain('<span class="badge">returned</span>');
    expect(done).not.toContain(`/bookings/${id}/return`);
    expect(done).not.toContain(`/bookings/${id}/collect`);
  });

  it("does not change anything on a GET or for other members", async () => {
    await book("2030-01-15T09:30", "2030-01-15T10:30");
    const id = /\/bookings\/(\d+)\/collect/.exec((await get("/bookings", alice.cookie)).body)?.[1] as string;
    expect((await get(`/bookings/${id}/collect`, alice.cookie)).statusCode).toBe(404);
    expect((await post(`/bookings/${id}/collect`, bob.cookie, {})).statusCode).toBe(403);
    expect((await get("/bookings", alice.cookie)).body).toContain(`/bookings/${id}/collect`);
    await post(`/bookings/${id}/collect`, alice.cookie, {});
    expect((await get(`/bookings/${id}/return`, alice.cookie)).statusCode).toBe(404);
    expect((await get("/bookings", alice.cookie)).body).toContain(`/bookings/${id}/return`);
  });

  it("flags overdue returns for admins", async () => {
    await book("2030-01-15T09:30", "2030-01-15T10:30");
    const id = /\/bookings\/(\d+)\/collect/.exec((await get("/bookings", alice.cookie)).body)?.[1] as string;
    await post(`/bookings/${id}/collect`, alice.cookie, {});
    const onTime = (await get("/admin/bookings", admin.cookie)).body;
    expect(onTime).not.toContain("badge-overdue");
    expect(onTime).toContain('Mark returned<span class="visually-hidden"> Projector &lt;A&gt;</span>');
    ctx.clock.now = new Date("2030-01-15T11:00:00Z");
    const page = (await get("/admin/bookings", admin.cookie)).body;
    expect(page).toContain('<span class="badge badge-overdue">overdue</span>');
    const returned = await post(`/bookings/${id}/return`, admin.cookie, { returnTo: "/admin/bookings" });
    expect(returned.headers.location).toBe("/admin/bookings?notice=returned");
    const after = (await get("/admin/bookings?notice=returned", admin.cookie)).body;
    expect(after).toContain("Marked as returned.");
    expect(after).not.toContain("badge-overdue");
  });

  it("requires a form token to collect", async () => {
    await book("2030-01-15T09:30", "2030-01-15T10:30");
    const id = /\/bookings\/(\d+)\/collect/.exec((await get("/bookings", alice.cookie)).body)?.[1] as string;
    const response = await post(`/bookings/${id}/collect`, alice.cookie, {}, "wrong");
    expect(response.statusCode).toBe(403);
    await post(`/bookings/${id}/collect`, alice.cookie, {});
    expect((await post(`/bookings/${id}/return`, alice.cookie, {}, "wrong")).statusCode).toBe(403);
    expect((await get("/bookings", alice.cookie)).body).toContain(`/bookings/${id}/return`);
  });
});

describe("admin pages", () => {
  it("creates, edits, retires and restores equipment", async () => {
    const created = await post("/admin/equipment", admin.cookie, { name: "Drill", category: "Tools", location: "Shop", description: "" });
    expect(created.headers.location).toBe("/admin/equipment?notice=created");

    const edited = await post(`/admin/equipment/${equipmentId}`, admin.cookie, { name: "Projector B", category: "AV" });
    expect(edited.headers.location).toBe("/admin/equipment?notice=saved");

    const retired = await post(`/admin/equipment/${equipmentId}/retire`, admin.cookie, {});
    expect(retired.headers.location).toBe("/admin/equipment?notice=retired");
    expect((await get("/admin/equipment", admin.cookie)).body).toContain("Restore");

    const restored = await post(`/admin/equipment/${equipmentId}/restore`, admin.cookie, {});
    expect(restored.headers.location).toBe("/admin/equipment?notice=restored");
  });

  it("shows validation errors on the equipment form", async () => {
    const response = await post("/admin/equipment", admin.cookie, { name: "", category: "" });
    expect(response.statusCode).toBe(400);
    expect(response.body).toContain("Name is required");
    expect(response.body).toContain("Category is required");
  });

  it("changes roles and reports the last-admin rule", async () => {
    const ok = await post(`/admin/users/${alice.userId}/role`, admin.cookie, { role: "admin" });
    expect(ok.headers.location).toBe("/admin/users?notice=role");

    const demoted = await post(`/admin/users/${alice.userId}/role`, admin.cookie, { role: "member" });
    expect(demoted.headers.location).toBe("/admin/users?notice=role");

    const blocked = await post(`/admin/users/${admin.userId}/role`, admin.cookie, { role: "member" });
    expect(blocked.statusCode).toBe(409);
    expect(blocked.body).toContain("At least one administrator is required");
  });
});
