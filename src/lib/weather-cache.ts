import { fetchOpenMeteoForecast } from "./open-meteo";
import { getSupabaseServerClient } from "./supabase";
import type { CitySlug, GtaCity, NormalizedForecast } from "./types";

const DEFAULT_CACHE_TTL_MINUTES = 60;
const REFRESH_COOLDOWN_MS = 60_000;

export class WeatherUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WeatherUnavailableError";
  }
}

export interface WeatherCacheRow {
  city_slug: CitySlug;
  forecast_json: NormalizedForecast;
  fetched_at: string;
  expires_at: string;
}

export interface WeatherCacheStore {
  get(citySlug: CitySlug): Promise<WeatherCacheRow | null>;
  upsert(city: GtaCity, forecast: NormalizedForecast, fetchedAt: string, expiresAt: string): Promise<void>;
}

export interface CachedForecastResult {
  forecast: NormalizedForecast;
  cache: {
    source: "cache" | "live" | "stale_cache";
    fetchedAt: string;
    expiresAt: string;
    isStale: boolean;
    warning?: string;
  };
}

export function getWeatherCacheTtlMs(): number {
  const raw = Number(process.env.WEATHER_CACHE_TTL_MINUTES ?? DEFAULT_CACHE_TTL_MINUTES);
  const minutes = Number.isFinite(raw)
    ? Math.max(5, Math.min(360, raw))
    : DEFAULT_CACHE_TTL_MINUTES;
  return minutes * 60_000;
}

function createSupabaseWeatherCacheStore(): WeatherCacheStore {
  return {
    async get(citySlug: CitySlug): Promise<WeatherCacheRow | null> {
      try {
        const supabase = getSupabaseServerClient();
        const { data, error } = await supabase
          .from("weather_cache")
          .select("city_slug, forecast_json, fetched_at, expires_at")
          .eq("city_slug", citySlug)
          .maybeSingle();

        if (error) {
          console.error("Supabase weather_cache read error:", error.message);
          return null;
        }

        if (!data) return null;
        return data as WeatherCacheRow;
      } catch (err) {
        console.error("Supabase weather_cache unavailable on read:", err);
        return null;
      }
    },

    async upsert(
      city: GtaCity,
      forecast: NormalizedForecast,
      fetchedAt: string,
      expiresAt: string
    ): Promise<void> {
      try {
        const supabase = getSupabaseServerClient();
        const { error } = await supabase.from("weather_cache").upsert(
          {
            city_slug: city.slug,
            city_name: city.name,
            latitude: city.latitude,
            longitude: city.longitude,
            timezone: forecast.timezone,
            forecast_json: forecast,
            fetched_at: fetchedAt,
            expires_at: expiresAt,
          },
          { onConflict: "city_slug" }
        );

        if (error) {
          console.error("Supabase weather_cache upsert error:", error.message);
        }
      } catch (err) {
        console.error("Supabase weather_cache unavailable on write:", err);
      }
    },
  };
}

/**
 * Returns a city's 7-day forecast using Supabase as the shared cache.
 * Calls Open-Meteo only when cache is missing, expired, or force-refreshed
 * outside a 60-second cooldown, and falls back to stale cache if Open-Meteo fails.
 */
export async function getCachedOrLiveForecast(
  city: GtaCity,
  options?: {
    forceRefresh?: boolean;
    now?: Date;
    ttlMs?: number;
    store?: WeatherCacheStore;
    fetchForecast?: (city: GtaCity) => Promise<NormalizedForecast>;
  }
): Promise<CachedForecastResult> {
  const now = options?.now ?? new Date();
  const ttlMs = options?.ttlMs ?? getWeatherCacheTtlMs();
  const store = options?.store ?? createSupabaseWeatherCacheStore();
  const fetchForecast = options?.fetchForecast ?? ((c) => fetchOpenMeteoForecast(c));

  const existing = await store.get(city.slug);
  const nowMs = now.getTime();

  if (existing) {
    const expiresMs = new Date(existing.expires_at).getTime();
    const fetchedMs = new Date(existing.fetched_at).getTime();
    const isFresh = Number.isFinite(expiresMs) && expiresMs > nowMs;
    const withinCooldown =
      Number.isFinite(fetchedMs) && nowMs - fetchedMs < REFRESH_COOLDOWN_MS;

    if (isFresh && (!options?.forceRefresh || withinCooldown)) {
      return {
        forecast: existing.forecast_json,
        cache: {
          source: "cache",
          fetchedAt: existing.fetched_at,
          expiresAt: existing.expires_at,
          isStale: false,
        },
      };
    }
  }

  try {
    const liveForecast = await fetchForecast(city);
    const fetchedAt = now.toISOString();
    const expiresAt = new Date(nowMs + ttlMs).toISOString();
    await store.upsert(city, liveForecast, fetchedAt, expiresAt);

    return {
      forecast: liveForecast,
      cache: {
        source: "live",
        fetchedAt,
        expiresAt,
        isStale: false,
      },
    };
  } catch (err) {
    console.error(`Open-Meteo fetch failed for ${city.slug}:`, err);

    if (existing) {
      return {
        forecast: existing.forecast_json,
        cache: {
          source: "stale_cache",
          fetchedAt: existing.fetched_at,
          expiresAt: existing.expires_at,
          isStale: true,
          warning:
            "Live weather updates are temporarily unavailable. Showing the most recent cached forecast.",
        },
      };
    }

    throw new WeatherUnavailableError(
      "Unable to load weather forecast right now. Please try again in a moment."
    );
  }
}
