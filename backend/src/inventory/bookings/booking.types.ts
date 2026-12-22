import type { UUID, DateRangeWithGuests } from '../../common/contracts';

export interface CreateHoldInput extends DateRangeWithGuests {
  a: UUID;
  offerVersion: number;
}

export interface Hold extends DateRangeWithGuests {
  id: UUID;
  a: UUID;
  name: string;
  nights: number;
  unitCents: number;
  totalCents: number;
  offerVersion: number;
  serverNow: string;
  expiresAt: string;
}

export type HoldResult = Hold | { bookingId: UUID };

export type BookingStatus = 'CONFIRMED' | 'CANCELLED';

export type BookingPhase = 'upcoming' | 'current' | 'past' | 'cancelled';

export interface Booking extends DateRangeWithGuests {
  id: UUID;
  a: UUID;
  name: string;
  nights: number;
  unitCents: number;
  totalCents: number;
  zone: string;
  status: BookingStatus;
  phase: BookingPhase;
  createdAt: string;
  cancelledAt?: string;
  version: number;
}

export interface ConfirmHoldResult {
  booking: Booking;
  created: boolean;
}

export interface BookingListQuery {
  status?: BookingPhase;
  page?: number;
  size?: number;
}
