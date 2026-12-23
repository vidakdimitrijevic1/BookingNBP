export type UUID = string;
export type DateOnly = string;

export const Role = {
  GUEST: 'GUEST',
  HOST: 'HOST',
  ADMIN: 'ADMIN',
} as const;

export type Role = (typeof Role)[keyof typeof Role];

export interface Actor {
  id: UUID;
  role: Role;
}

export interface DateRange {
  /** Inclusive arrival date in YYYY-MM-DD format. */
  from: DateOnly;
  /** Exclusive departure date in YYYY-MM-DD format. */
  to: DateOnly;
}

export interface DateRangeWithGuests extends DateRange {
  guests: number;
}

export interface Offer {
  id: UUID;
  cityId: UUID;
  hostId: UUID;
  name: string;
  /** Nightly price for the whole accommodation, in EUR cents. */
  priceCents: number;
  capacity: number;
  /** IANA time zone of the accommodation's city. */
  zone: string;
  version: number;
}

export type Candidate = Pick<Offer, 'id' | 'priceCents' | 'version'>;

export interface SearchQuery extends DateRangeWithGuests {
  cityId: UUID;
  minCents?: number;
  maxCents?: number;
  amenityIds?: UUID[];
  attractionId?: UUID;
  categoryId?: UUID;
  maxMeters?: number;
  sort?: 'priceAsc' | 'priceDesc';
  page?: number;
  size?: number;
}

export interface Page<T> {
  items: T[];
  page: number;
  size: number;
  total: number;
}

export interface SearchCard {
  id: UUID;
  name: string;
  city: {
    id: UUID;
    name: string;
  };
  priceCents: number;
  capacity: number;
  imageKey: string | null;
  amenities: Array<{
    id: UUID;
    name: string;
  }>;
  version: number;
  nights: number;
  totalCents: number;
  nearestMeters?: number;
}
