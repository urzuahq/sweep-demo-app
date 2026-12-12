import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestApp, setupUsers, type SignedIn, type TestContext } from "../helpers/app.js";

let ctx: TestContext;
let admin: SignedIn;
let alice: SignedIn;

beforeEach(async () => {
  ctx = await createTestApp();
  ({ admin, alice } = await setupUsers(ctx));
});
afterEach(() => ctx.close());

describe("users API", () => {
  it("lists users for admins only", async () => {
    const asAdmin = await ctx.app.inject({ method: "GET", url: "/api/users", headers: { cookie: admin.cookie } });
    expect(asAdmin.json().users.map((u: { name: string }) => u.name)).toEqual(["Ada Admin", "Alice Member", "Bob Member"]);
    expect(asAdmin.body).not.toContain("password");

    const asMember = await ctx.app.inject({ method: "GET", url: "/api/users", headers: { cookie: alice.cookie } });
    expect(asMember.statusCode).toBe(403);
    expect((await ctx.app.inject({ method: "GET", url: "/api/users" })).statusCode).toBe(401);
  });

  it("changes roles", async () => {
    const response = await ctx.app.inject({
      method: "PATCH",
      url: `/api/users/${alice.userId}/role`,
      headers: { cookie: admin.cookie },
      payload: { role: "admin" },
    });
    expect(response.json().user.role).toBe("admin");
  });

  it("rejects bad roles and self-lockout", async () => {
    const bad = await ctx.app.inject({
      method: "PATCH",
      url: `/api/users/${alice.userId}/role`,
      headers: { cookie: admin.cookie },
      payload: { role: "root" },
    });
    expect(bad.statusCode).toBe(400);

    const lockout = await ctx.app.inject({
      method: "PATCH",
      url: `/api/users/${admin.userId}/role`,
      headers: { cookie: admin.cookie },
      payload: { role: "member" },
    });
    expect(lockout.statusCode).toBe(409);
  });

  it("does not let members change roles", async () => {
    const response = await ctx.app.inject({
      method: "PATCH",
      url: `/api/users/${alice.userId}/role`,
      headers: { cookie: alice.cookie },
      payload: { role: "admin" },
    });
    expect(response.statusCode).toBe(403);
  });
});
