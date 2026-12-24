import { apiRequest } from "./client";

import type {
  DateRangeWithGuests,
  Page,
} from "../../../backend/src/common/contracts";

import type {
  Booking,
  BookingPhase,
  CreateHoldInput,
  HoldResult,
} from "../../../backend/src/inventory/bookings/booking.types";

export interface AccommodationDetail {
  id: string;
  name: string;
  description: string;
  address: string;
  priceCents: number;
  capacity: number;
  imageKey: string | null;
  version: number;

  city: {
    id: string;
    name: string;
    zone: string;
  };

  amenities: {
    id: string;
    name: string;
  }[];

  attractions: {
    id: string;
    name: string;
    distanceMeters: number;
  }[];
}

export interface Availability {
  available: boolean;
  days: {
    date: string;
    free: boolean;
  }[];
  version: number;
  unitCents: number;
  totalCents: number;
}

export interface SimilarAccommodation {
  id: string;
  name: string;
  score: number;
  sharedAmenities: string[];
  sharedAttractions: string[];
}

function stayParams(query: DateRangeWithGuests) {
  return new URLSearchParams({
    from: query.from,
    to: query.to,
    guests: String(query.guests),
  }).toString();
}

export function getAccommodation(id: string) {
  return apiRequest<AccommodationDetail>(`/accommodations/${id}`);
}

export function checkAvailability(id: string, query: DateRangeWithGuests) {
  return apiRequest<Availability>(
    `/accommodations/${id}/availability?${stayParams(query)}`,
  );
}

export async function getSimilar(id: string, query: DateRangeWithGuests) {
  const result = await apiRequest<{
    items: SimilarAccommodation[];
  }>(`/accommodations/${id}/similar?${stayParams(query)}`);

  return result.items;
}

export function createHold(input: CreateHoldInput, token: string, key: string) {
  return apiRequest<HoldResult>(
    "/holds",
    {
      method: "POST",
      headers: {
        "Idempotency-Key": key,
      },
      body: JSON.stringify(input),
    },
    token,
  );
}

export function getHold(id: string, token: string) {
  return apiRequest<HoldResult>(`/holds/${id}`, {}, token);
}

export function confirmHold(id: string, token: string) {
  return apiRequest<Booking>(`/holds/${id}/confirm`, { method: "POST" }, token);
}

export function releaseHold(id: string, token: string) {
  return apiRequest<void>(`/holds/${id}`, { method: "DELETE" }, token);
}

export function listBookings(token: string, status?: BookingPhase, page = 1) {
  const params = new URLSearchParams({
    page: String(page),
    size: "12",
  });

  if (status) {
    params.set("status", status);
  }

  return apiRequest<Page<Booking>>(
    `/me/reservations?${params.toString()}`,
    {},
    token,
  );
}

export function getBooking(id: string, token: string) {
  return apiRequest<Booking>(`/reservations/${id}`, {}, token);
}

export function cancelBooking(id: string, version: number, token: string) {
  return apiRequest<void>(
    `/reservations/${id}`,
    {
      method: "DELETE",
      headers: {
        "If-Match": String(version),
      },
    },
    token,
  );
}
