import type { Db } from "../db/connection.js";
import type { Session } from "../types.js";

interface SessionRow {
  user_id: number;
  csrf_token: string;
  expires_at: string;
}

export class SessionRepository {
  constructor(private readonly db: Db) {}

  create(tokenHash: string, userId: number, csrfToken: string, expiresAt: Date): void {
    this.db
      .prepare("INSERT INTO sessions (token_hash, user_id, csrf_token, created_at, expires_at) VALUES (?, ?, ?, ?, ?)")
      .run(tokenHash, userId, csrfToken, new Date().toISOString(), expiresAt.toISOString());
  }

  find(tokenHash: string, now: Date = new Date()): Session | undefined {
    const row = this.db
      .prepare("SELECT user_id, csrf_token, expires_at FROM sessions WHERE token_hash = ? AND expires_at > ?")
      .get(tokenHash, now.toISOString()) as SessionRow | undefined;
    return row && { userId: row.user_id, csrfToken: row.csrf_token, expiresAt: row.expires_at };
  }

  delete(tokenHash: string): void {
    this.db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
  }

  deleteForUser(userId: number): void {
    this.db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
  }

  deleteExpired(now: Date = new Date()): number {
    return this.db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now.toISOString()).changes;
  }
}
