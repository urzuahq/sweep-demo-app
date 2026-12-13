import type { FastifyInstance } from "fastify";
import { requireAdmin, requireUser } from "../auth-plugin.js";
import type { RouteDeps } from "../route-deps.js";
import { bookingQuerySchema, bookingSchema, idParamSchema, parse } from "../../validation.js";

export async function bookingApiRoutes(app: FastifyInstance, { services }: RouteDeps): Promise<void> {
  app.get("/api/bookings", async (request) => {
    const { user } = requireUser(request);
    const { scope } = parse(bookingQuerySchema, request.query);
    return { bookings: services.bookings.listForUser(user, scope) };
  });

  app.get("/api/bookings/all", async (request) => {
    requireAdmin(request);
    const { scope } = parse(bookingQuerySchema, request.query);
    return { bookings: services.bookings.listAll(scope) };
  });

  app.get("/api/bookings/:id", async (request) => {
    const { user } = requireUser(request);
    const { id } = parse(idParamSchema, request.params);
    return { booking: services.bookings.get(user, id) };
  });

  app.post("/api/bookings", async (request, reply) => {
    const { user } = requireUser(request);
    const input = parse(bookingSchema, request.body);
    const booking = services.bookings.create(user, {
      equipmentId: input.equipmentId,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      note: input.note,
    });
    return reply.code(201).send({ booking });
  });

  app.post("/api/bookings/:id/collect", async (request) => {
    const { user } = requireUser(request);
    const { id } = parse(idParamSchema, request.params);
    return { booking: services.bookings.collect(user, id) };
  });

  app.post("/api/bookings/:id/return", async (request) => {
    const { user } = requireUser(request);
    const { id } = parse(idParamSchema, request.params);
    return { booking: services.bookings.returnItem(user, id) };
  });

  app.delete("/api/bookings/:id", async (request) => {
    const { user } = requireUser(request);
    const { id } = parse(idParamSchema, request.params);
    return { booking: services.bookings.cancel(user, id) };
  });
}
