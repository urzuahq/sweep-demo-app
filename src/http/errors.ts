import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { ZodError } from "zod";
import { AppError } from "../errors.js";
import { errorPage } from "../views/pages/error.js";

interface ErrorBody {
  error: { code: string; message: string; fields?: Record<string, string> };
}

function describe(error: unknown): { status: number; body: ErrorBody["error"] } {
  if (error instanceof AppError) {
    return { status: error.status, body: { code: error.code, message: error.message, fields: error.fields } };
  }
  if (error instanceof ZodError) {
    return { status: 400, body: { code: "validation_failed", message: "Some fields are invalid" } };
  }
  const fastifyError = error as FastifyError;
  if (typeof fastifyError.statusCode === "number" && fastifyError.statusCode < 500) {
    return { status: fastifyError.statusCode, body: { code: "bad_request", message: fastifyError.message } };
  }
  return { status: 500, body: { code: "internal_error", message: "Something went wrong" } };
}

function wantsHtml(request: FastifyRequest): boolean {
  return !request.url.startsWith("/api/");
}

export function registerErrorHandling(app: FastifyInstance): void {
  app.setErrorHandler((error, request: FastifyRequest, reply: FastifyReply) => {
    const { status, body } = describe(error);
    if (status >= 500) request.log.error({ err: error }, "unhandled error");

    if (wantsHtml(request)) {
      return reply.code(status).type("text/html; charset=utf-8").send(errorPage(status, body.message, request.auth?.user ?? null).value);
    }
    return reply.code(status).send({ error: body } satisfies ErrorBody);
  });

  app.setNotFoundHandler((request, reply) => {
    if (wantsHtml(request)) {
      return reply.code(404).type("text/html; charset=utf-8").send(errorPage(404, "Page not found", request.auth?.user ?? null).value);
    }
    return reply.code(404).send({ error: { code: "not_found", message: "Route not found" } } satisfies ErrorBody);
  });
}
