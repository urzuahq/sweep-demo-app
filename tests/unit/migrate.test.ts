import { afterEach, describe, expect, it } from "vitest";
import { openDatabase } from "../../src/db/connection.js";
import { migrate } from "../../src/db/migrate.js";
import { migrations } from "../../src/db/migrations.js";

const dbs: ReturnType<typeof openDatabase>[] = [];
afterEach(() => {
  while (dbs.length) dbs.pop()?.close();
});

function memoryDb() {
  const db = openDatabase(":memory:");
  dbs.push(db);
  return db;
}

describe("migrate", () => {
  it("applies every migration once", () => {
    const db = memoryDb();
    expect(migrate(db)).toEqual(migrations.map((m) => m.version));
    expect(migrate(db)).toEqual([]);
  });

  it("creates the expected tables", () => {
    const db = memoryDb();
    migrate(db);
    const names = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .all()
      .map((row) => (row as { name: string }).name);
    expect(names).toEqual(["bookings", "equipment", "schema_migrations", "sessions", "users"]);
  });

  it("adds empty handover columns to existing bookings", () => {
    const db = memoryDb();
    migrate(db, migrations.filter((m) => m.version <= 3));
    db.prepare("INSERT INTO users (email, name, password_hash, created_at) VALUES ('a@x.test', 'A', 'h', 'now')").run();
    db.prepare("INSERT INTO equipment (name, category, created_at) VALUES ('E', 'C', 'now')").run();
    db.prepare("INSERT INTO bookings (equipment_id, user_id, starts_at, ends_at, created_at) VALUES (1, 1, 'a', 'b', 'now')").run();
    expect(migrate(db)).toEqual([4]);
    expect(db.prepare("SELECT collected_at, returned_at FROM bookings").get()).toEqual({ collected_at: null, returned_at: null });
  });

  it("rolls back a failing migration", () => {
    const db = memoryDb();
    expect(() =>
      migrate(db, [{ version: 1, name: "broken", sql: "CREATE TABLE t (id INTEGER); SELECT * FROM missing_table;" }]),
    ).toThrow();
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE name = 't'").all();
    expect(tables).toHaveLength(0);
  });

  it("enforces booking time ordering", () => {
    const db = memoryDb();
    migrate(db);
    db.prepare("INSERT INTO users (email, name, password_hash, created_at) VALUES ('a@x.test', 'A', 'h', 'now')").run();
    db.prepare("INSERT INTO equipment (name, category, created_at) VALUES ('E', 'C', 'now')").run();
    expect(() =>
      db
        .prepare("INSERT INTO bookings (equipment_id, user_id, starts_at, ends_at, created_at) VALUES (1, 1, 'b', 'a', 'now')")
        .run(),
    ).toThrow(/CHECK/);
  });
});
