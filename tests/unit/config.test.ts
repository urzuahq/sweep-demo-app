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

  it("caps the session lifetime at 30 days", () => {
    expect(MAX_SESSION_TTL_HOURS).toBe(720);
    expect(loadConfig({ SESSION_TTL_HOURS: "720" }).sessionTtlHours).toBe(720);
    expect(() => loadConfig({ SESSION_TTL_HOURS: "721" })).toThrow(/SESSION_TTL_HOURS must be at most 720/);
    expect(() => loadConfig({ SESSION_TTL_HOURS: "8760" })).toThrow(/SESSION_TTL_HOURS/);
  });

  it("refuses the default secret in production", () => {
    expect(() => loadConfig({ NODE_ENV: "production" })).toThrow(/SESSION_SECRET/);
    expect(() => loadConfig({ NODE_ENV: "production", SESSION_SECRET: "short" })).toThrow(/SESSION_SECRET/);
    expect(loadConfig({ NODE_ENV: "production", SESSION_SECRET: "x".repeat(40) }).nodeEnv).toBe("production");
  });
});
