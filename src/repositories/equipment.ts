import type { Db } from "../db/connection.js";
import type { Equipment, EquipmentStatus } from "../types.js";

interface EquipmentRow {
  id: number;
  name: string;
  category: string;
  location: string;
  description: string;
  status: EquipmentStatus;
  created_at: string;
}

function toEquipment(row: EquipmentRow): Equipment {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    location: row.location,
    description: row.description,
    status: row.status,
    createdAt: row.created_at,
  };
}

export interface EquipmentInput {
  name: string;
  category: string;
  location: string;
  description: string;
}

export interface EquipmentFilter {
  category?: string;
  status?: EquipmentStatus;
  search?: string;
}

export class EquipmentRepository {
  constructor(private readonly db: Db) {}

  create(input: EquipmentInput): Equipment {
    const result = this.db
      .prepare("INSERT INTO equipment (name, category, location, description, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(input.name, input.category, input.location, input.description, new Date().toISOString());
    return this.getById(Number(result.lastInsertRowid)) as Equipment;
  }

  getById(id: number): Equipment | undefined {
    const row = this.db.prepare("SELECT * FROM equipment WHERE id = ?").get(id) as EquipmentRow | undefined;
    return row && toEquipment(row);
  }

  list(filter: EquipmentFilter = {}): Equipment[] {
    const where: string[] = [];
    const params: string[] = [];
    if (filter.category) {
      where.push("category = ?");
      params.push(filter.category);
    }
    if (filter.status) {
      where.push("status = ?");
      params.push(filter.status);
    }
    if (filter.search) {
      where.push(
        "name LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\' OR location LIKE ? ESCAPE '\\'",
      );
      const pattern = `%${filter.search.replace(/[\\%_]/g, "\\$&")}%`;
      params.push(pattern, pattern, pattern);
    }
    const sql = `SELECT * FROM equipment ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY category COLLATE NOCASE, name COLLATE NOCASE`;
    return (this.db.prepare(sql).all(...params) as EquipmentRow[]).map(toEquipment);
  }

  categories(): string[] {
    const rows = this.db.prepare("SELECT DISTINCT category FROM equipment ORDER BY category COLLATE NOCASE").all();
    return rows.map((row) => (row as { category: string }).category);
  }

  update(id: number, input: EquipmentInput): Equipment | undefined {
    this.db
      .prepare("UPDATE equipment SET name = ?, category = ?, location = ?, description = ? WHERE id = ?")
      .run(input.name, input.category, input.location, input.description, id);
    return this.getById(id);
  }

  setStatus(id: number, status: EquipmentStatus): Equipment | undefined {
    this.db.prepare("UPDATE equipment SET status = ? WHERE id = ?").run(status, id);
    return this.getById(id);
  }
}
