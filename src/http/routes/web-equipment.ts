import type { FastifyInstance } from "fastify";
import { equipmentQuerySchema, idParamSchema, parse } from "../../validation.js";
import { equipmentDetailPage, equipmentListPage } from "../../views/pages/equipment.js";
import type { RouteDeps } from "../route-deps.js";
import { authOf, noticeFrom } from "./web-guard.js";

export async function equipmentWebRoutes(app: FastifyInstance, { services }: RouteDeps): Promise<void> {
  app.get("/equipment", async (request, reply) => {
    const { user, session } = authOf(request);
    const { category, search } = parse(equipmentQuerySchema, request.query);
    const items = services.equipment.list({ status: "active", category: category || undefined, search: search || undefined });
    return reply.type("text/html; charset=utf-8").send(
      equipmentListPage({
        user,
        csrfToken: session.csrfToken,
        notice: noticeFrom(request),
        items,
        categories: services.equipment.categories(),
        filter: { category, search },
      }).value,
    );
  });

  app.get("/equipment/:id", async (request, reply) => {
    const { user, session } = authOf(request);
    const { id } = parse(idParamSchema, request.params);
    const item = services.equipment.get(id);
    return reply.type("text/html; charset=utf-8").send(
      equipmentDetailPage({
        user,
        csrfToken: session.csrfToken,
        notice: noticeFrom(request),
        item,
        schedule: services.bookings.schedule(id),
        maintenance: services.bookings.maintenance(id),
      }).value,
    );
  });
}
