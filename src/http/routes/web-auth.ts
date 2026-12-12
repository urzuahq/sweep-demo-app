import type { FastifyInstance } from "fastify";
import { clearSessionCookie, setSessionCookie } from "../auth-plugin.js";
import { loginSchema, parse, registerSchema } from "../../validation.js";
import { loginPage, registerPage } from "../../views/pages/auth.js";
import type { RouteDeps } from "../route-deps.js";
import { formBody, noticeFrom, registerWebGuard, toFormFailure } from "./web-guard.js";

export async function authWebRoutes(app: FastifyInstance, { services, config }: RouteDeps): Promise<void> {
  registerWebGuard(app);
  const secure = config.nodeEnv === "production";

  app.get("/", async (request, reply) => reply.redirect(request.auth ? "/equipment" : "/login"));

  app.get("/login", async (request, reply) => reply.type("text/html; charset=utf-8").send(loginPage({ notice: noticeFrom(request) }).value));

  app.post("/login", async (request, reply) => {
    const body = formBody(request);
    try {
      const input = parse(loginSchema, body);
      const { session } = await services.auth.login(input.email, input.password);
      setSessionCookie(reply, session.token, session.expiresAt, secure);
      return reply.redirect("/equipment");
    } catch (error) {
      const failure = toFormFailure(error);
      return reply
        .code(failure.status)
        .type("text/html; charset=utf-8")
        .send(loginPage({ values: { email: body.email ?? "" }, errors: failure.errors, message: failure.message }).value);
    }
  });

  app.get("/register", async (_request, reply) => reply.type("text/html; charset=utf-8").send(registerPage().value));

  app.post("/register", async (request, reply) => {
    const body = formBody(request);
    try {
      const input = parse(registerSchema, body);
      const user = await services.auth.register(input);
      const session = services.auth.startSession(user.id);
      setSessionCookie(reply, session.token, session.expiresAt, secure);
      return reply.redirect("/equipment");
    } catch (error) {
      const failure = toFormFailure(error);
      return reply
        .code(failure.status)
        .type("text/html; charset=utf-8")
        .send(registerPage({ values: { name: body.name ?? "", email: body.email ?? "" }, errors: failure.errors, message: failure.message }).value);
    }
  });

  app.post("/logout", async (request, reply) => {
    if (request.auth) services.auth.logout(request.auth.token);
    clearSessionCookie(reply);
    return reply.redirect("/login?notice=signedout");
  });
}
