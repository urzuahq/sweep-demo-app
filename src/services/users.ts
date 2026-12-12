import { ConflictError, NotFoundError } from "../errors.js";
import type { SessionRepository } from "../repositories/sessions.js";
import type { UserRepository } from "../repositories/users.js";
import type { Role, User } from "../types.js";

export class UserService {
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
  ) {}

  list(): User[] {
    return this.users.list();
  }

  changeRole(actor: User, id: number, role: Role): User {
    const target = this.users.getById(id);
    if (!target) throw new NotFoundError("User");
    if (target.role === role) return target;
    if (target.role === "admin" && this.users.countAdmins() <= 1) {
      throw new ConflictError("At least one administrator is required");
    }
    const updated = this.users.setRole(id, role) as User;
    if (actor.id !== id) this.sessions.deleteForUser(id);
    return updated;
  }
}
