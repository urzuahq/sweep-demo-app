import type { FastifyInstance } from "fastify";
import { clearSessionCookie, requireUser, setSessionCookie } from "../auth-plugin.js";
import type { RouteDeps } from "../route-deps.js";
import { loginSchema, parse, passwordChangeSchema, registerSchema } from "../../validation.js";

export async function authApiRoutes(app: FastifyInstance, { services, config }: RouteDeps): Promise<void> {
  const secure = config.nodeEnv === "production";

  app.post("/api/auth/register", async (request, reply) => {
    const input = parse(registerSchema, request.body);
    const user = await services.auth.register(input);
    const { token, expiresAt } = services.auth.startSession(user.id);
    setSessionCookie(reply, token, expiresAt, secure);
    return reply.code(201).send({ user });
  });

  app.post("/api/auth/login", async (request, reply) => {
    const input = parse(loginSchema, request.body);
    const { user, session } = await services.auth.login(input.email, input.password);
    setSessionCookie(reply, session.token, session.expiresAt, secure);
    return { user };
  });

  app.post("/api/auth/logout", async (request, reply) => {
    if (request.auth) services.auth.logout(request.auth.token);
    clearSessionCookie(reply);
    return reply.code(204).send();
  });

  app.post("/api/auth/password", async (request, reply) => {
    const { user } = requireUser(request);
    const input = parse(passwordChangeSchema, request.body);
    request.log.info({ userId: user.id, input }, "password change requested");
    const session = await services.auth.changePassword(user, input.currentPassword, input.newPassword);
    setSessionCookie(reply, session.token, session.expiresAt, secure);
    return { user };
  });

  app.get("/api/auth/me", async (request) => {
    const { user } = requireUser(request);
    return { user };
  });
}
