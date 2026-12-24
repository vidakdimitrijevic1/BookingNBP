import type {
  SearchQuery,
  Page,
  SearchCard,
} from "../../../backend/src/common/contracts";
import { addDays, todayIn } from "../dates";
import { apiRequest } from "./client";

export function defaults(cityId: string): SearchQuery {
  const today = todayIn();
  return {
    cityId,
    from: addDays(today, 7),
    to: addDays(today, 9),
    guests: 2,
    sort: "priceAsc",
    page: 1,
    size: 12,
  };
}

function numberParam(
  params: URLSearchParams,
  name: string,
  limit: number,
  minimum = 0,
) {
  const raw = params.get(name);
  if (!raw || !/^\d+$/.test(raw)) return undefined;
  const value = Number(raw);
  return value >= minimum && value <= limit ? value : undefined;
}

export function readQuery(
  params: URLSearchParams,
  firstCity: string,
): SearchQuery {
  const base = defaults(firstCity);
  const date = (name: "from" | "to") => {
    const value = params.get(name);
    return value &&
      /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      Number.isFinite(Date.parse(value))
      ? value
      : base[name];
  };
  return {
    cityId: params.get("cityId") || base.cityId,
    from: date("from"),
    to: date("to"),
    guests: numberParam(params, "guests", 20, 1) ?? base.guests,
    minCents: numberParam(params, "minCents", 1_000_000),
    maxCents: numberParam(params, "maxCents", 1_000_000),
    amenityIds: params.getAll("amenityIds").slice(0, 20),
    categoryId: params.get("categoryId") || undefined,
    attractionId: params.get("attractionId") || undefined,
    maxMeters: numberParam(params, "maxMeters", 50_000),
    sort: params.get("sort") === "priceDesc" ? "priceDesc" : "priceAsc",
    page: numberParam(params, "page", 10000, 1) ?? 1,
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

export function searchAccommodations(query: SearchQuery) {
  return apiRequest<Page<SearchCard>>(
    "/accommodations/search?" + queryString(query),
  );
}
