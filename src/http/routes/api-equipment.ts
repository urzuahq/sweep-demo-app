import type { FastifyInstance } from "fastify";
import { requireAdmin, requireUser } from "../auth-plugin.js";
import type { RouteDeps } from "../route-deps.js";
import {
  equipmentQuerySchema,
  equipmentSchema,
  idParamSchema,
  maintenanceParamSchema,
  maintenanceSchema,
  parse,
} from "../../validation.js";

export async function equipmentApiRoutes(app: FastifyInstance, { services }: RouteDeps): Promise<void> {
  app.get("/api/equipment", async (request) => {
    requireUser(request);
    const filter = parse(equipmentQuerySchema, request.query);
    return { equipment: services.equipment.list({ status: "active", ...filter }) };
  });

  app.get("/api/equipment/:id", async (request) => {
    requireUser(request);
    const { id } = parse(idParamSchema, request.params);
    return { equipment: services.equipment.get(id) };
  });

  app.get("/api/equipment/:id/schedule", async (request) => {
    requireUser(request);
    const { id } = parse(idParamSchema, request.params);
    const bookings = services.bookings.schedule(id).map(({ id: bookingId, startsAt, endsAt }) => ({
      id: bookingId,
      startsAt,
      endsAt,
    }));
    return { bookings };
  });

  app.get("/api/equipment/:id/maintenance", async (request) => {
    requireUser(request);
    const { id } = parse(idParamSchema, request.params);
    return { windows: services.bookings.maintenance(id) };
  });

  app.post("/api/equipment/:id/maintenance", async (request, reply) => {
    requireAdmin(request);
    const { id } = parse(idParamSchema, request.params);
    const input = parse(maintenanceSchema, request.body);
    return reply.code(201).send({ window: services.bookings.scheduleMaintenance(id, input) });
  });

  app.delete("/api/equipment/:id/maintenance/:windowId", async (request, reply) => {
    requireAdmin(request);
    const { id, windowId } = parse(maintenanceParamSchema, request.params);
    services.bookings.cancelMaintenance(id, windowId);
    return reply.code(204).send();
  });

  app.post("/api/equipment", async (request, reply) => {
    requireAdmin(request);
    const input = parse(equipmentSchema, request.body);
    return reply.code(201).send({ equipment: services.equipment.create(input) });
  });

  app.put("/api/equipment/:id", async (request) => {
    requireAdmin(request);
    const { id } = parse(idParamSchema, request.params);
    const input = parse(equipmentSchema, request.body);
    return { equipment: services.equipment.update(id, input) };
  });

  app.post("/api/equipment/:id/retire", async (request) => {
    requireAdmin(request);
    const { id } = parse(idParamSchema, request.params);
    return services.equipment.retire(id);
  });

  app.post("/api/equipment/:id/restore", async (request) => {
    requireAdmin(request);
    const { id } = parse(idParamSchema, request.params);
    return { equipment: services.equipment.restore(id) };
  });
}
