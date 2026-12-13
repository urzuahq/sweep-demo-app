export type Role = "member" | "admin";
export type EquipmentStatus = "active" | "retired";
export type BookingStatus = "confirmed" | "cancelled";

export interface User {
  id: number;
  email: string;
  name: string;
  role: Role;
  createdAt: string;
}

export interface UserWithHash extends User {
  passwordHash: string;
}

export interface Equipment {
  id: number;
  name: string;
  category: string;
  location: string;
  description: string;
  status: EquipmentStatus;
  createdAt: string;
}

export interface Booking {
  id: number;
  equipmentId: number;
  userId: number;
  startsAt: string;
  endsAt: string;
  note: string;
  status: BookingStatus;
  createdAt: string;
  cancelledAt: string | null;
  collectedAt: string | null;
  returnedAt: string | null;
}

export interface BookingDetail extends Booking {
  equipmentName: string;
  userName: string;
}

export interface Session {
  userId: number;
  csrfToken: string;
  expiresAt: string;
}
