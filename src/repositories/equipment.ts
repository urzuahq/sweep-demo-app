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

interface MaintenanceRow {
  id: number;
  equipment_id: number;
  starts_at: string;
  ends_at: string;
  reason: string;
  created_at: string;
}

export interface MaintenanceWindow {
  id: number;
  equipmentId: number;
  startsAt: string;
  endsAt: string;
  reason: string;
  createdAt: string;
}

function toWindow(row: MaintenanceRow): MaintenanceWindow {
  return {
    id: row.id,
    equipmentId: row.equipment_id,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    reason: row.reason,
    createdAt: row.created_at,
  };
}

export interface NewMaintenanceWindow {
  startsAt: string;
  endsAt: string;
  reason: string;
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
      where.push("(name LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\')");
      const pattern = `%${filter.search.replace(/[\\%_]/g, "\\$&")}%`;
      params.push(pattern, pattern);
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

  addMaintenance(equipmentId: number, input: NewMaintenanceWindow): MaintenanceWindow {
    const result = this.db
      .prepare("INSERT INTO maintenance_windows (equipment_id, starts_at, ends_at, reason, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(equipmentId, input.startsAt, input.endsAt, input.reason, new Date().toISOString());
    return this.getMaintenance(Number(result.lastInsertRowid)) as MaintenanceWindow;
  }

  getMaintenance(id: number): MaintenanceWindow | undefined {
    const row = this.db.prepare("SELECT * FROM maintenance_windows WHERE id = ?").get(id) as MaintenanceRow | undefined;
    return row && toWindow(row);
  }

  listMaintenance(equipmentId: number, from: string): MaintenanceWindow[] {
    const rows = this.db
      .prepare("SELECT * FROM maintenance_windows WHERE equipment_id = ? AND ends_at > ? ORDER BY starts_at, id")
      .all(equipmentId, from) as MaintenanceRow[];
    return rows.map(toWindow);
  }

  findMaintenanceOverlapping(equipmentId: number, startsAt: string, endsAt: string): MaintenanceWindow[] {
    const rows = this.db
      .prepare("SELECT * FROM maintenance_windows WHERE equipment_id = ? AND starts_at < ? AND ends_at > ? ORDER BY starts_at")
      .all(equipmentId, endsAt, startsAt) as MaintenanceRow[];
    return rows.map(toWindow);
  }

  deleteMaintenance(id: number): void {
    this.db.prepare("DELETE FROM maintenance_windows WHERE id = ?").run(id);
  }
}
