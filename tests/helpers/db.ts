import { openDatabase, type Db } from "../../src/db/connection.js";
import { migrate } from "../../src/db/migrate.js";

export function memoryDb(): Db {
  const db = openDatabase(":memory:");
  migrate(db);
  return db;
}
