import { apiRequest } from "./client";

import type { City, Attraction, NamedRecord } from "../model";

export type Resource = "cities" | "amenities" | "categories" | "attractions";

export type CatalogInput =
  | Omit<City, "id">
  | Omit<Attraction, "id">
  | Omit<NamedRecord, "id">;

export function createRecord(
  resource: Resource,
  input: CatalogInput,
  token: string,
) {
  return apiRequest<unknown>(
    `/${resource}`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
    token,
  );
}

export function updateRecord(
  resource: Resource,
  id: string,
  version: number,
  input: CatalogInput,
  token: string,
) {
  return apiRequest<unknown>(
    `/${resource}/${id}`,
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

export function deleteRecord(
  resource: Resource,
  id: string,
  version: number,
  token: string,
) {
  return apiRequest<void>(
    `/${resource}/${id}`,
    {
      method: "DELETE",
      headers: {
        "If-Match": String(version),
      },
    },
    token,
  );
}
