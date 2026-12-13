import type { Db } from "../db/connection.js";
import type { Role, User, UserWithHash } from "../types.js";

interface UserRow {
  id: number;
  email: string;
  name: string;
  password_hash: string;
  role: Role;
  created_at: string;
}

function toUser(row: UserRow): User {
  return { id: row.id, email: row.email, name: row.name, role: row.role, createdAt: row.created_at };
}

export interface NewUser {
  email: string;
  name: string;
  passwordHash: string;
  role?: Role;
}

export class UserRepository {
  constructor(private readonly db: Db) {}

  create(input: NewUser): User {
    const result = this.db
      .prepare("INSERT INTO users (email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(input.email, input.name, input.passwordHash, input.role ?? "member", new Date().toISOString());
    return this.getById(Number(result.lastInsertRowid)) as User;
  }

  getById(id: number): User | undefined {
    const row = this.db.prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow | undefined;
    return row && toUser(row);
  }

  findByEmail(email: string): UserWithHash | undefined {
    const row = this.db.prepare("SELECT * FROM users WHERE email = ?").get(email) as UserRow | undefined;
    return row && { ...toUser(row), passwordHash: row.password_hash };
  }

  list(): User[] {
    const rows = this.db.prepare("SELECT * FROM users ORDER BY name COLLATE NOCASE, id").all() as UserRow[];
    return rows.map(toUser);
  }

  setRole(id: number, role: Role): User | undefined {
    this.db.prepare("UPDATE users SET role = ? WHERE id = ?").run(role, id);
    return this.getById(id);
  }

  setPasswordHash(id: number, passwordHash: string): void {
    this.db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(passwordHash, id);
  }

  countAdmins(): number {
    const row = this.db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin'").get() as { n: number };
    return row.n;
  }
}
