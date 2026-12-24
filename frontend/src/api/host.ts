import { apiRequest } from "./client";

import type { Apartment, ApartmentDraft } from "../model";

import type { DateRange } from "../../../backend/src/common/contracts";

import type {
  Block,
  CreateBlockInput,
  HostCalendar,
} from "../../../backend/src/inventory/blocks/block.types";

export type HostAccommodation = Omit<Apartment, "imageKey"> & {
  imageKey: string | null;
};

export type HostDraft = Omit<ApartmentDraft, "imageKey"> & {
  imageKey: string | null;
};

export async function listHostAccommodations(token: string) {
  const result = await apiRequest<{
    items: HostAccommodation[];
  }>("/host/accommodations", {}, token);

  return result.items;
}

export function createAccommodation(
  id: string,
  input: HostDraft,
  token: string,
) {
  return apiRequest<HostAccommodation>(
    "/accommodations",
    {
      method: "POST",
      body: JSON.stringify({ id, ...input }),
    },
    token,
  );
}

export function updateAccommodation(
  id: string,
  version: number,
  input: HostDraft,
  token: string,
) {
  return apiRequest<HostAccommodation>(
    `/accommodations/${id}`,
    {
      method: "PUT",
      headers: {
        "If-Match": String(version),
      },
      body: JSON.stringify(input),
    },
    token,
  );
}

export function deleteAccommodation(
  id: string,
  version: number,
  token: string,
) {
  return apiRequest<void>(
    `/accommodations/${id}`,
    {
      method: "DELETE",
      headers: {
        "If-Match": String(version),
      },
    },
    token,
  );
}

export function getCalendar(id: string, range: DateRange, token: string) {
  const params = new URLSearchParams({
    from: range.from,
    to: range.to,
  });

  return apiRequest<HostCalendar>(
    `/host/accommodations/${id}/calendar?${params.toString()}`,
    {},
    token,
  );
}

export function createBlock(
  id: string,
  input: CreateBlockInput,
  token: string,
  key: string,
) {
  return apiRequest<Block>(
    `/host/accommodations/${id}/blocks`,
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

export function getBlock(id: string, token: string) {
  return apiRequest<Block>(`/host/blocks/${id}`, {}, token);
}

export function updateBlock(
  id: string,
  version: number,
  range: DateRange,
  token: string,
) {
  return apiRequest<Block>(
    `/host/blocks/${id}`,
    {
      method: "PUT",
      headers: {
        "If-Match": String(version),
      },
      body: JSON.stringify(range),
    },
    token,
  );
}

export function deleteBlock(id: string, version: number, token: string) {
  return apiRequest<void>(
    `/host/blocks/${id}`,
    {
      method: "DELETE",
      headers: {
        "If-Match": String(version),
      },
    },
    token,
  );
}
