import { timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { AppError, ForbiddenError } from "../../errors.js";
import type { AuthContext } from "../auth-plugin.js";

const PUBLIC_PATHS = new Set(["/", "/login", "/register"]);

export function formBody(request: FastifyRequest): Record<string, string> {
  const body = request.body;
  if (typeof body !== "object" || body === null) return {};
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(body)) {
    if (typeof value === "string") out[key] = value;
  }
  return out;
}

function tokensMatch(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Signed-in checks, admin checks for /admin pages, and CSRF verification for form posts. */
export function registerWebGuard(app: FastifyInstance): void {
  app.addHook("preHandler", async (request, reply) => {
    const path = request.routeOptions.url ?? "/";
    if (PUBLIC_PATHS.has(path)) {
      if (request.method === "GET" && request.auth && path !== "/") return reply.redirect("/equipment");
      return;
    }
    if (!request.auth) return reply.redirect("/login");

    if (path.startsWith("/admin") && request.auth.user.role !== "admin") {
      throw new ForbiddenError("Administrator access is required");
    }
    if (request.method === "POST") {
      const token = formBody(request)._csrf ?? "";
      if (!tokensMatch(token, request.auth.session.csrfToken)) {
        throw new AppError(403, "invalid_csrf", "The form expired. Go back, reload the page and try again.");
      }
    }
  });
}

export function authOf(request: FastifyRequest): AuthContext {
  if (!request.auth) throw new ForbiddenError();
  return request.auth;
}

export function noticeFrom(request: FastifyRequest): string | undefined {
  const value = (request.query as Record<string, unknown> | undefined)?.notice;
  return typeof value === "string" ? value : undefined;
}

export interface FormFailure {
  status: number;
  message: string;
  errors: Record<string, string>;
}

/** Turns validation and conflict errors into something a form can show; rethrows everything else. */
export function toFormFailure(error: unknown): FormFailure {
  if (error instanceof AppError && (error.status === 400 || error.status === 401 || error.status === 409)) {
    return { status: error.status, message: error.message, errors: error.fields ?? {} };
  }
  throw error;
}
