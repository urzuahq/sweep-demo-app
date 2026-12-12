import type { FastifyInstance } from "fastify";
import { requireAdmin } from "../auth-plugin.js";
import type { RouteDeps } from "../route-deps.js";
import { idParamSchema, parse, roleSchema } from "../../validation.js";

export async function adminApiRoutes(app: FastifyInstance, { services }: RouteDeps): Promise<void> {
  app.get("/api/users", async (request) => {
    requireAdmin(request);
    return { users: services.users.list() };
  });

  app.patch("/api/users/:id/role", async (request) => {
    const { user } = requireAdmin(request);
    const { id } = parse(idParamSchema, request.params);
    const { role } = parse(roleSchema, request.body);
    return { user: services.users.changeRole(user, id, role) };
  });
}
