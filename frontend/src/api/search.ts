import type { SearchQuery } from '../../../backend/src/common/contracts';
import { isAvailable } from './demo';
import { addDays, todayIn } from '../dates';
import type { Apartment, DemoData } from '../model';

export function defaults(cityId: string): SearchQuery {
  const today = todayIn();
  return { cityId, from: addDays(today, 7), to: addDays(today, 9), guests: 2, sort: 'priceAsc', page: 1, size: 12 };
}

function numberParam(params: URLSearchParams, name: string, limit: number, minimum = 0) {
  const raw = params.get(name);
  if (!raw || !/^\d+$/.test(raw)) return undefined;
  const value = Number(raw);
  return value >= minimum && value <= limit ? value : undefined;
}

export function readQuery(params: URLSearchParams, firstCity: string): SearchQuery {
  const base = defaults(firstCity);
  const date = (name: 'from' | 'to') => {
    const value = params.get(name);
    return value && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) ? value : base[name];
  };
  return {
    cityId: params.get('cityId') || base.cityId,
    from: date('from'),
    to: date('to'),
    guests: numberParam(params, 'guests', 20, 1) ?? base.guests,
    minCents: numberParam(params, 'minCents', 1_000_000),
    maxCents: numberParam(params, 'maxCents', 1_000_000),
    amenityIds: params.getAll('amenityIds').slice(0, 20),
    categoryId: params.get('categoryId') || undefined,
    attractionId: params.get('attractionId') || undefined,
    maxMeters: numberParam(params, 'maxMeters', 50_000),
    sort: params.get('sort') === 'priceDesc' ? 'priceDesc' : 'priceAsc',
    page: numberParam(params, 'page', 10000, 1) ?? 1,
    size: 12,
  };
}

export function queryString(query: SearchQuery) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) {
      for (const item of value) params.append(key, item);
    } else if (value !== undefined) {
      params.set(key, String(value));
    }
  }
  return params.toString();
}

export function nearest(data: DemoData, apartment: Apartment, query: SearchQuery) {
  if (!query.attractionId && !query.categoryId) return undefined;
  let result: number | undefined;
  for (const link of apartment.near) {
    const attraction = data.attractions.find((item) => item.id === link.attractionId);
    if (!attraction || (query.attractionId && attraction.id !== query.attractionId)
      || (query.categoryId && attraction.categoryId !== query.categoryId)) continue;
    if (result === undefined || link.distanceMeters < result) result = link.distanceMeters;
  }
  return result;
}

export function searchOffers(data: DemoData, query: SearchQuery) {
  const matches = data.apartments.filter((offer) => {
    if (offer.cityId !== query.cityId || !isAvailable(data, offer, query)) return false;
    if (query.minCents !== undefined && offer.priceCents < query.minCents) return false;
    if (query.maxCents !== undefined && offer.priceCents > query.maxCents) return false;
    if (query.amenityIds?.some((id) => !offer.amenityIds.includes(id))) return false;
    if (!query.attractionId && !query.categoryId) return true;
    const distance = nearest(data, offer, query);
    return distance !== undefined && distance <= (query.maxMeters ?? 1000);
  });
  matches.sort((left, right) => query.sort === 'priceDesc'
    ? right.priceCents - left.priceCents : left.priceCents - right.priceCents);
  const size = query.size ?? 12;
  const pages = Math.max(1, Math.ceil(matches.length / size));
  const page = Math.min(query.page ?? 1, pages);
  return { items: matches.slice((page - 1) * size, page * size), total: matches.length, page, pages };
}

export function similarOffers(data: DemoData, apartment: Apartment, query: SearchQuery) {
  const closeAttractions = apartment.near.filter((item) => item.distanceMeters <= 1000).map((item) => item.attractionId);
  return data.apartments
    .filter((item) => item.id !== apartment.id && item.cityId === apartment.cityId && isAvailable(data, item, query))
    .map((item) => {
      const sharedAmenities = item.amenityIds.filter((id) => apartment.amenityIds.includes(id));
      const sharedAttractions = item.near.filter((link) =>
        link.distanceMeters <= 1000 && closeAttractions.includes(link.attractionId),
      ).map((link) => link.attractionId);
      return { item, sharedAmenities, sharedAttractions, score: sharedAmenities.length + 2 * sharedAttractions.length };
    })
    .filter((item) => item.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, 5);
}
