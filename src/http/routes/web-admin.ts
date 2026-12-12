import type { FastifyInstance } from "fastify";
import { equipmentSchema, idParamSchema, parse, roleSchema } from "../../validation.js";
import { adminEquipmentPage, equipmentFormPage } from "../../views/pages/equipment.js";
import { usersPage } from "../../views/pages/users.js";
import type { RouteDeps } from "../route-deps.js";
import { authOf, formBody, noticeFrom, toFormFailure } from "./web-guard.js";

export async function adminWebRoutes(app: FastifyInstance, { services }: RouteDeps): Promise<void> {
  app.get("/admin/equipment", async (request, reply) => {
    const { user, session } = authOf(request);
    return reply
      .type("text/html; charset=utf-8")
      .send(adminEquipmentPage({ user, csrfToken: session.csrfToken, notice: noticeFrom(request), items: services.equipment.list() }).value);
  });

  app.get("/admin/equipment/new", async (request, reply) => {
    const { user, session } = authOf(request);
    return reply.type("text/html; charset=utf-8").send(equipmentFormPage({ user, csrfToken: session.csrfToken }).value);
  });

  app.post("/admin/equipment", async (request, reply) => {
    const { user, session } = authOf(request);
    const body = formBody(request);
    try {
      services.equipment.create(parse(equipmentSchema, body));
      return reply.redirect("/admin/equipment?notice=created");
    } catch (error) {
      const failure = toFormFailure(error);
      return reply
        .code(failure.status)
        .type("text/html; charset=utf-8")
        .send(equipmentFormPage({ user, csrfToken: session.csrfToken, values: body, errors: failure.errors, message: failure.message }).value);
    }
  });

  app.get("/admin/equipment/:id/edit", async (request, reply) => {
    const { user, session } = authOf(request);
    const { id } = parse(idParamSchema, request.params);
    const item = services.equipment.get(id);
    return reply.type("text/html; charset=utf-8").send(equipmentFormPage({ user, csrfToken: session.csrfToken, item }).value);
  });

  app.post("/admin/equipment/:id", async (request, reply) => {
    const { user, session } = authOf(request);
    const { id } = parse(idParamSchema, request.params);
    const body = formBody(request);
    try {
      services.equipment.update(id, parse(equipmentSchema, body));
      return reply.redirect("/admin/equipment?notice=saved");
    } catch (error) {
      const failure = toFormFailure(error);
      const item = services.equipment.get(id);
      return reply
        .code(failure.status)
        .type("text/html; charset=utf-8")
        .send(equipmentFormPage({ user, csrfToken: session.csrfToken, item, values: body, errors: failure.errors, message: failure.message }).value);
    }
  });

  app.post("/admin/equipment/:id/retire", async (request, reply) => {
    const { id } = parse(idParamSchema, request.params);
    services.equipment.retire(id);
    return reply.redirect("/admin/equipment?notice=retired");
  });

  app.post("/admin/equipment/:id/restore", async (request, reply) => {
    const { id } = parse(idParamSchema, request.params);
    services.equipment.restore(id);
    return reply.redirect("/admin/equipment?notice=restored");
  });

  app.get("/admin/users", async (request, reply) => {
    const { user, session } = authOf(request);
    return reply
      .type("text/html; charset=utf-8")
      .send(usersPage({ user, csrfToken: session.csrfToken, notice: noticeFrom(request), users: services.users.list() }).value);
  });

  app.post("/admin/users/:id/role", async (request, reply) => {
    const { user, session } = authOf(request);
    const { id } = parse(idParamSchema, request.params);
    try {
      const { role } = parse(roleSchema, formBody(request));
      services.users.changeRole(user, id, role);
      return reply.redirect("/admin/users?notice=role");
    } catch (error) {
      const failure = toFormFailure(error);
      return reply
        .code(failure.status)
        .type("text/html; charset=utf-8")
        .send(usersPage({ user, csrfToken: session.csrfToken, users: services.users.list(), message: failure.message }).value);
    }
  });
}
