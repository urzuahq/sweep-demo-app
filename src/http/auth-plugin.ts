import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import fp from "fastify-plugin";
import type { Config } from "../config.js";
import { ForbiddenError, UnauthorizedError } from "../errors.js";
import type { Services } from "../container.js";
import type { Session, User } from "../types.js";

export const SESSION_COOKIE = "sid";

export interface AuthContext {
  user: User;
  session: Session;
  token: string;
}

declare module "fastify" {
  interface FastifyRequest {
    auth: AuthContext | null;
  }
}

export function requireUser(request: FastifyRequest): AuthContext {
  if (!request.auth) throw new UnauthorizedError();
  return request.auth;
}

export function requireAdmin(request: FastifyRequest): AuthContext {
  const auth = requireUser(request);
  if (auth.user.role !== "admin") throw new ForbiddenError("Administrator access is required");
  return auth;
}

export function setSessionCookie(reply: FastifyReply, token: string, expiresAt: Date, secure: boolean): void {
  reply.setCookie(SESSION_COOKIE, token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure,
    signed: true,
    expires: expiresAt,
  });
}

export function clearSessionCookie(reply: FastifyReply): void {
  reply.clearCookie(SESSION_COOKIE, { path: "/" });
}

interface Options {
  services: Services;
  config: Config;
}

export const authPlugin = fp(async (app: FastifyInstance, { services }: Options) => {
  app.decorateRequest("auth", null);

  app.addHook("onRequest", async (request) => {
    const raw = request.cookies[SESSION_COOKIE];
    if (!raw) return;
    const unsigned = request.unsignCookie(raw);
    if (!unsigned.valid) return;
    const resolved = services.auth.resolveSession(unsigned.value);
    if (resolved) request.auth = { ...resolved, token: unsigned.value };
  });
});
