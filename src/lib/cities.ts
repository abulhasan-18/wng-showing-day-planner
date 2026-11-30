import type { CitySlug, GtaCity } from "./types";

export const GTA_CITIES: readonly GtaCity[] = [
  {
    slug: "toronto",
    name: "Toronto",
    region: "Downtown & Central GTA",
    latitude: 43.6532,
    longitude: -79.3832,
  },
  {
    slug: "mississauga",
    name: "Mississauga",
    region: "Peel Region",
    latitude: 43.589,
    longitude: -79.6441,
  },
  {
    slug: "brampton",
    name: "Brampton",
    region: "Peel Region",
    latitude: 43.7315,
    longitude: -79.7624,
  },
  {
    slug: "vaughan",
    name: "Vaughan",
    region: "York Region",
    latitude: 43.8361,
    longitude: -79.4983,
  },
  {
    slug: "oakville",
    name: "Oakville",
    region: "Halton Region",
    latitude: 43.4675,
    longitude: -79.6877,
  },
  {
    slug: "milton",
    name: "Milton",
    region: "Halton Region",
    latitude: 43.5183,
    longitude: -79.8774,
  },
] as const;

export const DEFAULT_CITY_SLUG: CitySlug = "toronto";

const CITY_MAP = new Map<string, GtaCity>(
  GTA_CITIES.map((city) => [city.slug, city])
);

/** Returns a supported GTA city by slug, or null if unsupported. */
export function getCityBySlug(slug: string | null | undefined): GtaCity | null {
  if (!slug) return null;
  return CITY_MAP.get(slug.trim().toLowerCase()) ?? null;
}

export function isValidCitySlug(slug: string): slug is CitySlug {
  return CITY_MAP.has(slug.trim().toLowerCase());
}
