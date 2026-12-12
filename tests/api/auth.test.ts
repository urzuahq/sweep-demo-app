import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cookieFrom, createTestApp, registerUser, type TestContext } from "../helpers/app.js";

let ctx: TestContext;
beforeEach(async () => {
  ctx = await createTestApp();
});
afterEach(() => ctx.close());

describe("POST /api/auth/register", () => {
  it("creates an account, signs in and returns the user without a hash", async () => {
    const response = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { name: "Sam", email: "Sam@Example.test", password: "a-long-password" },
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().user).toMatchObject({ name: "Sam", email: "sam@example.test", role: "admin" });
    expect(response.body).not.toContain("passwordHash");
    expect(response.headers["set-cookie"]).toMatch(/HttpOnly/i);
    expect(response.headers["set-cookie"]).toMatch(/SameSite=Lax/i);
  });

  it("returns field errors for invalid input", async () => {
    const response = await ctx.app.inject({ method: "POST", url: "/api/auth/register", payload: { name: "", email: "x", password: "y" } });
    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("validation_failed");
    expect(Object.keys(response.json().error.fields)).toEqual(["name", "email", "password"]);
  });

  it("rejects duplicate emails", async () => {
    await registerUser(ctx, "Sam", "sam@example.test");
    const response = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { name: "Sam 2", email: "sam@example.test", password: "a-long-password" },
    });
    expect(response.statusCode).toBe(409);
  });

  it("rejects form-encoded bodies", async () => {
    const response = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/register",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: "name=a&email=b&password=c",
    });
    expect(response.statusCode).toBe(415);
    expect(response.json().error.code).toBe("bad_request");
  });
});

describe("login and sessions", () => {
  it("logs in and reads /me", async () => {
    await registerUser(ctx, "Sam", "sam@example.test", "a-long-password");
    const login = await ctx.app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: "SAM@example.test", password: "a-long-password" },
    });
    expect(login.statusCode).toBe(200);

    const me = await ctx.app.inject({ method: "GET", url: "/api/auth/me", headers: { cookie: cookieFrom(login) } });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.email).toBe("sam@example.test");
  });

  it("rejects a wrong password", async () => {
    await registerUser(ctx, "Sam", "sam@example.test", "a-long-password");
    const login = await ctx.app.inject({ method: "POST", url: "/api/auth/login", payload: { email: "sam@example.test", password: "nope" } });
    expect(login.statusCode).toBe(401);
    expect(login.json().error.message).toBe("Incorrect email or password");
  });

  it("requires a session for /me", async () => {
    expect((await ctx.app.inject({ method: "GET", url: "/api/auth/me" })).statusCode).toBe(401);
  });

  it("ignores tampered cookies", async () => {
    const { cookie } = await registerUser(ctx, "Sam", "sam@example.test");
    const tampered = `${cookie.slice(0, -2)}xx`;
    expect((await ctx.app.inject({ method: "GET", url: "/api/auth/me", headers: { cookie: tampered } })).statusCode).toBe(401);
  });

  it("logout invalidates the session", async () => {
    const { cookie } = await registerUser(ctx, "Sam", "sam@example.test");
    const out = await ctx.app.inject({ method: "POST", url: "/api/auth/logout", headers: { cookie } });
    expect(out.statusCode).toBe(204);
    expect((await ctx.app.inject({ method: "GET", url: "/api/auth/me", headers: { cookie } })).statusCode).toBe(401);
  });

  it("expires sessions after the configured lifetime", async () => {
    const { cookie } = await registerUser(ctx, "Sam", "sam@example.test");
    ctx.clock.now = new Date("2030-03-01T00:00:00Z");
    expect((await ctx.app.inject({ method: "GET", url: "/api/auth/me", headers: { cookie } })).statusCode).toBe(401);
  });
});

describe("misc", () => {
  it("serves a health check", async () => {
    const response = await ctx.app.inject({ method: "GET", url: "/healthz" });
    expect(response.json()).toEqual({ status: "ok" });
  });

  it("returns JSON 404s under /api", async () => {
    const response = await ctx.app.inject({ method: "GET", url: "/api/nothing" });
    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe("not_found");
  });
});
