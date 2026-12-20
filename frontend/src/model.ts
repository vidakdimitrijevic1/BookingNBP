import type { Actor, DateRange, DateRangeWithGuests, Offer } from '../../backend/src/common/contracts';

export interface User extends Actor {
  displayName: string;
}

export interface Session {
  user: User;
  accessToken?: string;
  expiresAt?: string;
}

export interface NamedRecord {
  id: string;
  name: string;
}

export interface City extends NamedRecord {
  countryCode: string;
  zone: string;
}

export interface Attraction extends NamedRecord {
  cityId: string;
  categoryId: string;
  description: string;
}

export interface NearAttraction {
  attractionId: string;
  distanceMeters: number;
}

export interface Apartment extends Offer {
  description: string;
  address: string;
  amenityIds: string[];
  near: NearAttraction[];
  imageKey?: string;
}

export type ApartmentDraft = Omit<Apartment, 'id' | 'hostId' | 'version' | 'zone'>;

export interface Stay extends DateRangeWithGuests {
  id: string;
  apartmentId: string;
  guestId: string;
  name: string;
  zone: string;
  unitCents: number;
  totalCents: number;
}

export interface Hold extends Stay {
  expiresAt: number;
}

export interface Booking extends Stay {
  cancelled: boolean;
}

export interface Block extends DateRange {
  id: string;
  apartmentId: string;
}

export interface DemoData {
  cities: City[];
  amenities: NamedRecord[];
  categories: NamedRecord[];
  attractions: Attraction[];
  apartments: Apartment[];
  holds: Hold[];
  bookings: Booking[];
  blocks: Block[];
}
