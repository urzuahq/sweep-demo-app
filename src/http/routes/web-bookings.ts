import type { FastifyInstance } from "fastify";
import { ConflictError } from "../../errors.js";
import { bookingCalendar } from "../../util/ics.js";
import { bookingQuerySchema, bookingSchema, idParamSchema, parse } from "../../validation.js";
import { allBookingsPage, myBookingsPage } from "../../views/pages/bookings.js";
import { equipmentDetailPage } from "../../views/pages/equipment.js";
import type { RouteDeps } from "../route-deps.js";
import { authOf, formBody, noticeFrom, toFormFailure } from "./web-guard.js";

const RETURN_TARGETS = new Set(["/bookings", "/admin/bookings"]);

export async function bookingWebRoutes(app: FastifyInstance, deps: RouteDeps): Promise<void> {
  const { services } = deps;
  app.get("/bookings", async (request, reply) => {
    const { user, session } = authOf(request);
    const { scope } = parse(bookingQuerySchema, request.query);
    const now = deps.now();
    const bookings = services.bookings.listForUser(user, scope);
    return reply
      .type("text/html; charset=utf-8")
      .send(myBookingsPage({ user, csrfToken: session.csrfToken, notice: noticeFrom(request), bookings, scope, now }).value);
  });

  app.get("/admin/bookings", async (request, reply) => {
    const { user, session } = authOf(request);
    const { scope } = parse(bookingQuerySchema, request.query);
    const now = deps.now();
    const bookings = services.bookings.listAll(scope);
    return reply
      .type("text/html; charset=utf-8")
      .send(allBookingsPage({ user, csrfToken: session.csrfToken, notice: noticeFrom(request), bookings, scope, now }).value);
  });

  app.post("/bookings", async (request, reply) => {
    const { user, session } = authOf(request);
    const body = formBody(request);
    try {
      const input = parse(bookingSchema, body);
      services.bookings.create(user, input);
      return reply.redirect("/bookings?notice=booked");
    } catch (error) {
      const failure = toFormFailure(error);
      const equipmentId = Number(body.equipmentId);
      const item = services.equipment.get(equipmentId);
      return reply
        .code(failure.status)
        .type("text/html; charset=utf-8")
        .send(
          equipmentDetailPage({
            user,
            csrfToken: session.csrfToken,
            item,
            schedule: services.bookings.schedule(item.id),
            form: { values: body, errors: failure.errors, message: failure.message },
          }).value,
        );
    }
  });

  app.get("/bookings/:id/calendar.ics", async (request, reply) => {
    const { user } = authOf(request);
    const { id } = parse(idParamSchema, request.params);
    const booking = services.bookings.get(user, id);
    if (booking.status !== "confirmed") throw new ConflictError("Cancelled bookings cannot be added to a calendar");
    return reply
      .type("text/calendar; charset=utf-8")
      .header("cache-control", "public, max-age=3600")
      .header("content-disposition", `attachment; filename="booking-${booking.id}.ics"`)
      .send(bookingCalendar(booking, deps.now()));
  });

  app.post("/bookings/:id/cancel", async (request, reply) => {
    const { user } = authOf(request);
    const { id } = parse(idParamSchema, request.params);
    services.bookings.cancel(user, id);
    const returnTo = formBody(request).returnTo ?? "";
    const target = RETURN_TARGETS.has(returnTo) ? returnTo : "/bookings";
    return reply.redirect(`${target}?notice=cancelled`);
  });
}
