import type { Config } from "./config.js";
import type { Db } from "./db/connection.js";
import { BookingRepository } from "./repositories/bookings.js";
import { EquipmentRepository } from "./repositories/equipment.js";
import { SessionRepository } from "./repositories/sessions.js";
import { UserRepository } from "./repositories/users.js";
import { AuthService } from "./services/auth.js";
import { BookingService } from "./services/bookings.js";
import { EquipmentService } from "./services/equipment.js";
import { UserService } from "./services/users.js";

export interface Services {
  auth: AuthService;
  users: UserService;
  equipment: EquipmentService;
  bookings: BookingService;
}

export function createServices(db: Db, config: Pick<Config, "sessionTtlHours">, now: () => Date = () => new Date()): Services {
  const userRepo = new UserRepository(db);
  const sessionRepo = new SessionRepository(db);
  const equipmentRepo = new EquipmentRepository(db);
  const bookingRepo = new BookingRepository(db);

  return {
    auth: new AuthService(userRepo, sessionRepo, config.sessionTtlHours, now),
    users: new UserService(userRepo, sessionRepo),
    equipment: new EquipmentService(equipmentRepo, bookingRepo, now),
    bookings: new BookingService(bookingRepo, equipmentRepo, now),
  };
}
