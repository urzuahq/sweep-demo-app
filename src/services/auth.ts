import { createHash, randomBytes } from "node:crypto";
import { ConflictError, UnauthorizedError, ValidationError } from "../errors.js";
import type { SessionRepository } from "../repositories/sessions.js";
import type { UserRepository } from "../repositories/users.js";
import type { Role, Session, User } from "../types.js";
import { addHours } from "../util/time.js";
import { hashPassword, verifyPassword } from "./passwords.js";

export interface IssuedSession {
  token: string;
  csrfToken: string;
  expiresAt: Date;
}

export interface Registration {
  email: string;
  name: string;
  password: string;
}

const DUMMY_HASH = "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$" + "A".repeat(86) + "==";

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    private readonly sessionTtlHours: number,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async register(input: Registration, role?: Role): Promise<User> {
    if (this.users.findByEmail(input.email)) {
      throw new ConflictError("An account with this email already exists", { email: "Already registered" });
    }
    const passwordHash = await hashPassword(input.password);
    const effectiveRole = role ?? (this.users.list().length === 0 ? "admin" : "member");
    return this.users.create({ email: input.email, name: input.name, passwordHash, role: effectiveRole });
  }

  async login(email: string, password: string): Promise<{ user: User; session: IssuedSession }> {
    const found = this.users.findByEmail(email);
    const ok = await verifyPassword(password, found?.passwordHash ?? DUMMY_HASH);
    if (!found || !ok) throw new UnauthorizedError("Incorrect email or password");

    const { passwordHash: _passwordHash, ...user } = found;
    return { user, session: this.startSession(user.id) };
  }

  async changePassword(user: User, currentPassword: string, newPassword: string, currentToken: string): Promise<void> {
    const found = this.users.findByEmail(user.email);
    if (!found || !(await verifyPassword(currentPassword, found.passwordHash))) {
      throw new ValidationError({ currentPassword: "Current password is incorrect" });
    }
    if (newPassword === currentPassword) {
      throw new ValidationError({ newPassword: "New password must be different from the current one" });
    }
    this.users.setPasswordHash(user.id, await hashPassword(newPassword));
    const current = this.sessions.find(hashToken(currentToken), this.now());
    this.sessions.deleteForUser(user.id);
    if (current) {
      this.sessions.create(hashToken(currentToken), user.id, current.csrfToken, new Date(current.expiresAt));
    }
  }

  startSession(userId: number): IssuedSession {
    const token = randomBytes(32).toString("base64url");
    const csrfToken = randomBytes(24).toString("base64url");
    const expiresAt = addHours(this.now(), this.sessionTtlHours);
    this.sessions.create(hashToken(token), userId, csrfToken, expiresAt);
    return { token, csrfToken, expiresAt };
  }

  resolveSession(token: string): { user: User; session: Session } | undefined {
    const session = this.sessions.find(hashToken(token), this.now());
    if (!session) return undefined;
    const user = this.users.getById(session.userId);
    return user && { user, session };
  }

  logout(token: string): void {
    this.sessions.delete(hashToken(token));
  }
}
