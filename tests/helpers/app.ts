import type { FastifyInstance, LightMyRequestResponse } from "fastify";
import { loadConfig } from "../../src/config.js";
import { createServices, type Services } from "../../src/container.js";
import { openDatabase, type Db } from "../../src/db/connection.js";
import { migrate } from "../../src/db/migrate.js";
import { buildApp } from "../../src/http/app.js";

export interface TestContext {
  app: FastifyInstance;
  db: Db;
  services: Services;
  clock: { now: Date };
  close: () => Promise<void>;
}

export async function createTestApp(start = new Date("2030-01-15T09:00:00Z")): Promise<TestContext> {
  const config = loadConfig({ NODE_ENV: "test", DATABASE_PATH: ":memory:" });
  const db = openDatabase(":memory:");
  migrate(db);
  const clock = { now: start };
  const services = createServices(db, config, () => clock.now);
  const app = await buildApp({ config, services, now: () => clock.now });
  await app.ready();
  return {
    app,
    db,
    services,
    clock,
    close: async () => {
      await app.close();
      db.close();
    },
  };
}

export function cookieFrom(response: LightMyRequestResponse): string {
  const header = response.headers["set-cookie"];
  const first = Array.isArray(header) ? header[0] : header;
  if (!first) throw new Error("response did not set a cookie");
  return first.split(";")[0] as string;
}

export interface SignedIn {
  cookie: string;
  userId: number;
}

export async function registerUser(
  ctx: TestContext,
  name: string,
  email: string,
  password = "correct horse battery",
): Promise<SignedIn> {
  const response = await ctx.app.inject({ method: "POST", url: "/api/auth/register", payload: { name, email, password } });
  if (response.statusCode !== 201) throw new Error(`register failed: ${response.body}`);
  return { cookie: cookieFrom(response), userId: response.json().user.id };
}

/** First registered account becomes admin; later ones are members. */
export async function setupUsers(ctx: TestContext): Promise<{ admin: SignedIn; alice: SignedIn; bob: SignedIn }> {
  const admin = await registerUser(ctx, "Ada Admin", "ada@example.test");
  const alice = await registerUser(ctx, "Alice Member", "alice@example.test");
  const bob = await registerUser(ctx, "Bob Member", "bob@example.test");
  return { admin, alice, bob };
}

export async function createEquipment(ctx: TestContext, adminCookie: string, name = "Projector A"): Promise<number> {
  const response = await ctx.app.inject({
    method: "POST",
    url: "/api/equipment",
    headers: { cookie: adminCookie },
    payload: { name, category: "AV", location: "Room 1" },
  });
  return response.json().equipment.id;
}
