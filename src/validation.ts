import { z } from "zod";
import { ValidationError } from "./errors.js";
import { parseInputValue, parseInstant } from "./util/time.js";

const trimmed = (label: string, max: number) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} must be at most ${max} characters`);

const optionalText = (label: string, max: number) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be at most ${max} characters`)
    .optional()
    .default("");

const instant = (label: string) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .transform((value, ctx) => {
      const date = parseInstant(value) ?? parseInputValue(value);
      if (!date) ctx.addIssue({ code: "custom", message: `${label} is not a valid date and time` });
      return date as Date;
    });

export const registerSchema = z.object({
  name: trimmed("Name", 80),
  email: z
    .string({ error: "Email is required" })
    .trim()
    .toLowerCase()
    .min(1, "Email is required")
    .max(254, "Email is too long")
    .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Enter a valid email address"),
  password: z
    .string({ error: "Password is required" })
    .min(10, "Password must be at least 10 characters")
    .max(200, "Password must be at most 200 characters"),
});

export const loginSchema = z.object({
  email: z.string({ error: "Email is required" }).trim().toLowerCase().min(1, "Email is required"),
  password: z.string({ error: "Password is required" }).min(1, "Password is required"),
});

export const passwordChangeSchema = z.object({
  currentPassword: z.string({ error: "Current password is required" }).min(1, "Current password is required"),
  newPassword: z
    .string({ error: "New password is required" })
    .trim()
    .min(10, "New password must be at least 10 characters")
    .max(200, "New password must be at most 200 characters"),
});

export const equipmentSchema = z.object({
  name: trimmed("Name", 100),
  category: trimmed("Category", 50),
  location: optionalText("Location", 100),
  description: optionalText("Description", 1000),
});

export const bookingSchema = z.object({
  equipmentId: z.coerce.number({ error: "Choose a piece of equipment" }).int().positive("Choose a piece of equipment"),
  startsAt: instant("Start time"),
  endsAt: instant("End time"),
  note: optionalText("Note", 280),
});

export const roleSchema = z.object({
  role: z.enum(["member", "admin"], { error: "Role must be member or admin" }),
});

export const idParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const equipmentQuerySchema = z.object({
  category: z.string().trim().max(50).optional(),
  search: z.string().trim().max(100).optional(),
  status: z.enum(["active", "retired"]).optional(),
});

export const bookingQuerySchema = z.object({
  scope: z.enum(["upcoming", "all"]).optional().default("upcoming"),
});

/** Parses input with a schema, converting the first issue per field into a ValidationError. */
export function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input ?? {});
  if (result.success) return result.data;

  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join(".") || "_";
    fields[key] ??= issue.message;
  }
  throw new ValidationError(fields);
}
