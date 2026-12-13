import type { FastifyInstance } from "fastify";
import { requireAdmin, requireUser } from "../auth-plugin.js";
import type { RouteDeps } from "../route-deps.js";
import { bookingNoteSchema, bookingQuerySchema, bookingSchema, idParamSchema, parse } from "../../validation.js";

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

  app.patch("/api/bookings/:id", async (request, reply) => {
    const { user } = requireUser(request);
    const { id } = parse(idParamSchema, request.params);
    const { note } = parse(bookingNoteSchema, request.body);
    const booking = services.bookings.editNote(user, id, note);
    return reply.code(200).send({ booking });
  });

  app.delete("/api/bookings/:id", async (request) => {
    const { user } = requireUser(request);
    const { id } = parse(idParamSchema, request.params);
    return { booking: services.bookings.cancel(user, id) };
  });
}
