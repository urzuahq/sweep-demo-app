import { describe, expect, it } from "vitest";
import { DEV_SESSION_SECRET, loadConfig, MAX_SESSION_TTL_HOURS } from "../../src/config.js";

describe("loadConfig", () => {
  it("uses development defaults", () => {
    const config = loadConfig({});
    expect(config).toMatchObject({ nodeEnv: "development", port: 3000, host: "127.0.0.1", sessionSecret: DEV_SESSION_SECRET });
  });

  it("reads overrides", () => {
    const config = loadConfig({ PORT: "8080", DATABASE_PATH: "/var/lib/app.db", SESSION_TTL_HOURS: "12" });
    expect(config.port).toBe(8080);
    expect(config.databasePath).toBe("/var/lib/app.db");
    expect(config.sessionTtlHours).toBe(12);
  });

  it("rejects an invalid port", () => {
    expect(() => loadConfig({ PORT: "abc" })).toThrow(/PORT/);
    expect(() => loadConfig({ PORT: "-1" })).toThrow(/PORT/);
  });

  it("accepts session lifetimes up to 30 days", () => {
    expect(MAX_SESSION_TTL_HOURS).toBe(720);
    expect(loadConfig({ SESSION_TTL_HOURS: "1" }).sessionTtlHours).toBe(1);
    expect(loadConfig({ SESSION_TTL_HOURS: "720" }).sessionTtlHours).toBe(720);
  });

  it("refuses session lifetimes above 30 days", () => {
    expect(() => loadConfig({ SESSION_TTL_HOURS: "721" })).toThrow('SESSION_TTL_HOURS must be at most 720, got "721"');
    expect(() => loadConfig({ SESSION_TTL_HOURS: "8760" })).toThrow('SESSION_TTL_HOURS must be at most 720, got "8760"');
  });

  it("keeps the default lifetime when the variable is unset or empty", () => {
    expect(loadConfig({}).sessionTtlHours).toBe(168);
    expect(loadConfig({ SESSION_TTL_HOURS: "" }).sessionTtlHours).toBe(168);
  });

  it("keeps the existing checks for other values and settings", () => {
    expect(() => loadConfig({ SESSION_TTL_HOURS: "0" })).toThrow('SESSION_TTL_HOURS must be a positive integer, got "0"');
    expect(loadConfig({ PORT: "9007199254740993" }).port).toBeGreaterThan(Number.MAX_SAFE_INTEGER);
  });

  it("refuses the default secret in production", () => {
    expect(() => loadConfig({ NODE_ENV: "production" })).toThrow(/SESSION_SECRET/);
    expect(() => loadConfig({ NODE_ENV: "production", SESSION_SECRET: "short" })).toThrow(/SESSION_SECRET/);
    expect(loadConfig({ NODE_ENV: "production", SESSION_SECRET: "x".repeat(40) }).nodeEnv).toBe("production");
  });
});
