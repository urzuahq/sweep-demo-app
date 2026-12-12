import { ConflictError, NotFoundError } from "../errors.js";
import type { BookingRepository } from "../repositories/bookings.js";
import type { EquipmentFilter, EquipmentInput, EquipmentRepository } from "../repositories/equipment.js";
import type { Equipment } from "../types.js";

export class EquipmentService {
  constructor(
    private readonly equipment: EquipmentRepository,
    private readonly bookings: BookingRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  list(filter?: EquipmentFilter): Equipment[] {
    return this.equipment.list(filter);
  }

  categories(): string[] {
    return this.equipment.categories();
  }

  get(id: number): Equipment {
    const item = this.equipment.getById(id);
    if (!item) throw new NotFoundError("Equipment");
    return item;
  }

  create(input: EquipmentInput): Equipment {
    return this.equipment.create(input);
  }

  update(id: number, input: EquipmentInput): Equipment {
    this.get(id);
    return this.equipment.update(id, input) as Equipment;
  }

  retire(id: number): { equipment: Equipment; cancelledBookings: number } {
    const item = this.get(id);
    if (item.status === "retired") throw new ConflictError("Equipment is already retired");
    const cancelledBookings = this.bookings.cancelUpcomingForEquipment(id, this.now().toISOString());
    const equipment = this.equipment.setStatus(id, "retired") as Equipment;
    return { equipment, cancelledBookings };
  }

  restore(id: number): Equipment {
    const item = this.get(id);
    if (item.status === "active") throw new ConflictError("Equipment is already active");
    return this.equipment.setStatus(id, "active") as Equipment;
  }
}
