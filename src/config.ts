export interface Config {
  nodeEnv: "development" | "production" | "test";
  host: string;
  port: number;
  databasePath: string;
  sessionSecret: string;
  sessionTtlHours: number;
  logLevel: string;
}

export const DEV_SESSION_SECRET = "dev-only-not-a-real-secret-0000000000";
export const MAX_SESSION_TTL_HOURS = 24 * 30;

type Env = Record<string, string | undefined>;

function parseIntVar(env: Env, name: string, fallback: number, max?: number): number {
  const raw = env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer, got "${raw}"`);
  }
  if (max !== undefined && raw > String(max)) {
    throw new Error(`${name} must be at most ${max}, got "${raw}"`);
  }
  return value;
}

export function loadConfig(env: Env = process.env): Config {
  const nodeEnv = env.NODE_ENV === "production" ? "production" : env.NODE_ENV === "test" ? "test" : "development";
  const sessionSecret = env.SESSION_SECRET || DEV_SESSION_SECRET;

  if (nodeEnv === "production" && (sessionSecret === DEV_SESSION_SECRET || sessionSecret.length < 32)) {
    throw new Error("SESSION_SECRET must be set to a random string of at least 32 characters in production");
  }

  return {
    nodeEnv,
    host: env.HOST || "127.0.0.1",
    port: parseIntVar(env, "PORT", 3000),
    databasePath: env.DATABASE_PATH || "data/app.db",
    sessionSecret,
    sessionTtlHours: parseIntVar(env, "SESSION_TTL_HOURS", 24 * 7, MAX_SESSION_TTL_HOURS),
    logLevel: env.LOG_LEVEL || (nodeEnv === "test" ? "silent" : "info"),
  };
}
