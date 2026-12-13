import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../errors.js";
import type { BookingFilter, BookingRepository } from "../repositories/bookings.js";
import type { EquipmentRepository, MaintenanceWindow } from "../repositories/equipment.js";
import type { Booking, BookingDetail, User } from "../types.js";
import { isOnSlotBoundary, minutesBetween, SLOT_MINUTES } from "../util/time.js";

export const MIN_BOOKING_MINUTES = 30;
export const MAX_BOOKING_MINUTES = 8 * 60;
export const MAX_ADVANCE_DAYS = 60;
export const MAX_ACTIVE_BOOKINGS_PER_USER = 10;

export type BookingScope = "upcoming" | "all";

export interface BookingRequest {
  equipmentId: number;
  startsAt: Date;
  endsAt: Date;
  note: string;
}

export function validateSlot(startsAt: Date, endsAt: Date, now: Date): Record<string, string> {
  const errors: Record<string, string> = {};

  if (startsAt.getTime() <= now.getTime()) {
    errors.startsAt = "Start time must be in the future";
  } else if (startsAt.getTime() > now.getTime() + MAX_ADVANCE_DAYS * 24 * 60 * 60_000) {
    errors.startsAt = `Bookings can be made at most ${MAX_ADVANCE_DAYS} days ahead`;
  } else if (!isOnSlotBoundary(startsAt)) {
    errors.startsAt = `Start time must be on a ${SLOT_MINUTES}-minute boundary`;
  }

  if (!isOnSlotBoundary(endsAt)) {
    errors.endsAt = `End time must be on a ${SLOT_MINUTES}-minute boundary`;
  } else {
    const minutes = minutesBetween(startsAt, endsAt);
    if (minutes < MIN_BOOKING_MINUTES) {
      errors.endsAt = `A booking must last at least ${MIN_BOOKING_MINUTES} minutes`;
    } else if (minutes > MAX_BOOKING_MINUTES) {
      errors.endsAt = `A booking can last at most ${MAX_BOOKING_MINUTES / 60} hours`;
    }
  }

  return errors;
}

export class BookingService {
  constructor(
    private readonly bookings: BookingRepository,
    private readonly equipment: EquipmentRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  create(user: User, request: BookingRequest): Booking {
    const now = this.now();
    const item = this.equipment.getById(request.equipmentId);
    if (!item) throw new NotFoundError("Equipment");
    if (item.status !== "active") throw new ConflictError("This equipment is retired and cannot be booked");

    const fieldErrors = validateSlot(request.startsAt, request.endsAt, now);
    if (Object.keys(fieldErrors).length > 0) throw new ValidationError(fieldErrors);

    if (this.bookings.countActiveForUser(user.id, now.toISOString()) >= MAX_ACTIVE_BOOKINGS_PER_USER) {
      throw new ConflictError(`You can hold at most ${MAX_ACTIVE_BOOKINGS_PER_USER} upcoming bookings`);
    }

    const startsAt = request.startsAt.toISOString();
    const endsAt = request.endsAt.toISOString();
    if (this.equipment.findMaintenanceOverlapping(item.id, startsAt, endsAt).length > 0) {
      throw new ConflictError("The equipment is unavailable for maintenance at that time", {
        startsAt: "Equipment is under maintenance",
      });
    }
    const clash = this.bookings.findOverlapping(item.id, startsAt, endsAt);
    if (clash.length > 0) {
      throw new ConflictError("That time overlaps an existing booking", { startsAt: "Slot is already taken" });
    }

    return this.bookings.create({ equipmentId: item.id, userId: user.id, startsAt, endsAt, note: request.note });
  }

  get(user: User, id: number): BookingDetail {
    const booking = this.bookings.getDetail(id);
    if (!booking) throw new NotFoundError("Booking");
    if (booking.userId !== user.id && user.role !== "admin") throw new ForbiddenError();
    return booking;
  }

  listForUser(user: User, scope: BookingScope = "all"): BookingDetail[] {
    return this.bookings.list({ ...this.scopeFilter(scope), userId: user.id });
  }

  listAll(scope: BookingScope = "all"): BookingDetail[] {
    return this.bookings.list(this.scopeFilter(scope));
  }

  private scopeFilter(scope: BookingScope): BookingFilter {
    return scope === "upcoming" ? { status: "confirmed", from: this.now().toISOString() } : {};
  }

  schedule(equipmentId: number): BookingDetail[] {
    if (!this.equipment.getById(equipmentId)) throw new NotFoundError("Equipment");
    return this.bookings.list({ equipmentId, status: "confirmed", from: this.now().toISOString() });
  }

  maintenance(equipmentId: number): MaintenanceWindow[] {
    if (!this.equipment.getById(equipmentId)) throw new NotFoundError("Equipment");
    return this.equipment.listMaintenance(equipmentId, this.now().toISOString());
  }

  scheduleMaintenance(equipmentId: number, window: { startsAt: Date; endsAt: Date; reason: string }): MaintenanceWindow {
    if (!this.equipment.getById(equipmentId)) throw new NotFoundError("Equipment");
    if (window.endsAt.getTime() <= window.startsAt.getTime()) {
      throw new ValidationError({ endsAt: "End time must be after the start time" });
    }
    if (window.endsAt.getTime() <= this.now().getTime()) {
      throw new ValidationError({ endsAt: "End time must be in the future" });
    }
    const startsAt = window.startsAt.toISOString();
    const endsAt = window.endsAt.toISOString();
    const clash = this.bookings.findOverlapping(equipmentId, startsAt, endsAt);
    if (clash.length > 0) {
      throw new ConflictError(`${clash.length} confirmed booking(s) overlap this window; cancel them first`);
    }
    return this.equipment.addMaintenance(equipmentId, { startsAt, endsAt, reason: window.reason });
  }

  cancelMaintenance(equipmentId: number, windowId: number): void {
    const window = this.equipment.getMaintenance(windowId);
    if (!window || window.equipmentId !== equipmentId) throw new NotFoundError("Maintenance window");
    this.equipment.deleteMaintenance(windowId);
  }

  cancel(user: User, id: number): Booking {
    const booking = this.bookings.getById(id);
    if (!booking) throw new NotFoundError("Booking");
    if (booking.userId !== user.id && user.role !== "admin") throw new ForbiddenError();
    if (booking.status === "cancelled") throw new ConflictError("Booking is already cancelled");
    if (new Date(booking.startsAt).getTime() <= this.now().getTime()) {
      throw new ConflictError("Bookings that have started can no longer be cancelled");
    }
    return this.bookings.cancel(id) as Booking;
  }
}
