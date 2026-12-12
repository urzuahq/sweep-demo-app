import { fileURLToPath } from "node:url";
import cookie from "@fastify/cookie";
import formbody from "@fastify/formbody";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance } from "fastify";
import type { Config } from "../config.js";
import type { Services } from "../container.js";
import { authPlugin } from "./auth-plugin.js";
import { registerErrorHandling } from "./errors.js";
import { adminApiRoutes } from "./routes/api-admin.js";
import { authApiRoutes } from "./routes/api-auth.js";
import { bookingApiRoutes } from "./routes/api-bookings.js";
import { equipmentApiRoutes } from "./routes/api-equipment.js";
import { adminWebRoutes } from "./routes/web-admin.js";
import { authWebRoutes } from "./routes/web-auth.js";
import { bookingWebRoutes } from "./routes/web-bookings.js";
import { equipmentWebRoutes } from "./routes/web-equipment.js";

const PUBLIC_DIR = fileURLToPath(new URL("../../public/", import.meta.url));

export interface AppDeps {
  config: Config;
  services: Services;
  now?: () => Date;
}

export async function buildApp({ config, services, now = () => new Date() }: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger: { level: config.logLevel }, bodyLimit: 64 * 1024 });

  await app.register(cookie, { secret: config.sessionSecret });
  await app.register(authPlugin, { services, config });
  await app.register(fastifyStatic, { root: PUBLIC_DIR, prefix: "/static/" });
  registerErrorHandling(app);

  app.get("/healthz", async () => ({ status: "ok" }));

  const routeDeps = { services, config, now };
  await app.register(async (api) => {
    await authApiRoutes(api, routeDeps);
    await equipmentApiRoutes(api, routeDeps);
    await bookingApiRoutes(api, routeDeps);
    await adminApiRoutes(api, routeDeps);
  });

  await app.register(async (web) => {
    await web.register(formbody);
    await authWebRoutes(web, routeDeps);
    await equipmentWebRoutes(web, routeDeps);
    await bookingWebRoutes(web, routeDeps);
    await adminWebRoutes(web, routeDeps);
  });

  return app;
}
