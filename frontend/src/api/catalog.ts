import { apiRequest } from "./client";
import type { City, NamedRecord, Attraction } from "../model";

export type Versioned<T> = T & {
  version: number;
};

async function listRecords<T>(path: string) {
  const result = await apiRequest<{
    items: Versioned<T>[];
  }>(path);

  return result.items;
}

export function listCities() {
  return listRecords<City>("/cities");
}

export function listAmenities() {
  return listRecords<NamedRecord>("/amenities");
}

export function listCategories() {
  return listRecords<NamedRecord>("/categories");
}

export function listAttractions() {
  return listRecords<Attraction>("/attractions");
}

export async function loadCatalog() {
  const [cities, amenities, categories, attractions] = await Promise.all([
    listCities(),
    listAmenities(),
    listCategories(),
    listAttractions(),
  ]);

  return { cities, amenities, categories, attractions };
}
