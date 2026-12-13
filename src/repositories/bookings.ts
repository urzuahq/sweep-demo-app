import type { Db } from "../db/connection.js";
import type { Booking, BookingDetail, BookingStatus } from "../types.js";

interface BookingRow {
  id: number;
  equipment_id: number;
  user_id: number;
  starts_at: string;
  ends_at: string;
  note: string;
  status: BookingStatus;
  created_at: string;
  cancelled_at: string | null;
  collected_at: string | null;
  returned_at: string | null;
}

interface BookingDetailRow extends BookingRow {
  equipment_name: string;
  user_name: string;
}

function toBooking(row: BookingRow): Booking {
  return {
    id: row.id,
    equipmentId: row.equipment_id,
    userId: row.user_id,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    note: row.note,
    status: row.status,
    createdAt: row.created_at,
    cancelledAt: row.cancelled_at,
    collectedAt: row.collected_at,
    returnedAt: row.returned_at,
  };
}

function toDetail(row: BookingDetailRow): BookingDetail {
  return { ...toBooking(row), equipmentName: row.equipment_name, userName: row.user_name };
}

export interface NewBooking {
  equipmentId: number;
  userId: number;
  startsAt: string;
  endsAt: string;
  note: string;
}

export interface BookingFilter {
  userId?: number;
  equipmentId?: number;
  status?: BookingStatus;
  from?: string;
}

const DETAIL_SELECT = `
  SELECT b.*, e.name AS equipment_name, u.name AS user_name
  FROM bookings b
  JOIN equipment e ON e.id = b.equipment_id
  JOIN users u ON u.id = b.user_id
`;

export class BookingRepository {
  constructor(private readonly db: Db) {}

  create(input: NewBooking): Booking {
    const result = this.db
      .prepare(
        "INSERT INTO bookings (equipment_id, user_id, starts_at, ends_at, note, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(input.equipmentId, input.userId, input.startsAt, input.endsAt, input.note, new Date().toISOString());
    return this.getById(Number(result.lastInsertRowid)) as Booking;
  }

  getById(id: number): Booking | undefined {
    const row = this.db.prepare("SELECT * FROM bookings WHERE id = ?").get(id) as BookingRow | undefined;
    return row && toBooking(row);
  }

  getDetail(id: number): BookingDetail | undefined {
    const row = this.db.prepare(`${DETAIL_SELECT} WHERE b.id = ?`).get(id) as BookingDetailRow | undefined;
    return row && toDetail(row);
  }

  list(filter: BookingFilter = {}): BookingDetail[] {
    const where: string[] = [];
    const params: (string | number)[] = [];
    if (filter.userId !== undefined) {
      where.push("b.user_id = ?");
      params.push(filter.userId);
    }
    if (filter.equipmentId !== undefined) {
      where.push("b.equipment_id = ?");
      params.push(filter.equipmentId);
    }
    if (filter.status) {
      where.push("b.status = ?");
      params.push(filter.status);
    }
    if (filter.from) {
      where.push("(b.ends_at > ? OR (b.collected_at IS NOT NULL AND b.returned_at IS NULL))");
      params.push(filter.from);
    }
    const sql = `${DETAIL_SELECT} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY b.starts_at, b.id`;
    return (this.db.prepare(sql).all(...params) as BookingDetailRow[]).map(toDetail);
  }

  findOverlapping(equipmentId: number, startsAt: string, endsAt: string): Booking[] {
    const rows = this.db
      .prepare(
        `SELECT * FROM bookings
         WHERE equipment_id = ? AND status = 'confirmed' AND starts_at < ? AND ends_at > ?
         ORDER BY starts_at`,
      )
      .all(equipmentId, endsAt, startsAt) as BookingRow[];
    return rows.map(toBooking);
  }

  countActiveForUser(userId: number, from: string): number {
    const row = this.db
      .prepare("SELECT COUNT(*) AS n FROM bookings WHERE user_id = ? AND status = 'confirmed' AND ends_at > ?")
      .get(userId, from) as { n: number };
    return row.n;
  }

  cancel(id: number): Booking | undefined {
    this.db
      .prepare("UPDATE bookings SET status = 'cancelled', cancelled_at = ? WHERE id = ? AND status = 'confirmed'")
      .run(new Date().toISOString(), id);
    return this.getById(id);
  }

  markCollected(id: number, at: string): Booking | undefined {
    this.db.prepare("UPDATE bookings SET collected_at = ? WHERE id = ? AND collected_at IS NULL").run(at, id);
    return this.getById(id);
  }

  markReturned(id: number, at: string): Booking | undefined {
    this.db.prepare("UPDATE bookings SET returned_at = ? WHERE id = ? AND returned_at IS NULL").run(at, id);
    return this.getById(id);
  }

  cancelUpcomingForEquipment(equipmentId: number, from: string): number {
    return this.db
      .prepare(
        "UPDATE bookings SET status = 'cancelled', cancelled_at = ? WHERE equipment_id = ? AND status = 'confirmed' AND starts_at >= ?",
      )
      .run(new Date().toISOString(), equipmentId, from).changes;
  }
}
