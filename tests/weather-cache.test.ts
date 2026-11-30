import { describe, expect, it, vi } from "vitest";
import { getCityBySlug } from "@/lib/cities";
import type { NormalizedForecast } from "@/lib/types";
import {
  getCachedOrLiveForecast,
  WeatherUnavailableError,
  type WeatherCacheRow,
  type WeatherCacheStore,
} from "@/lib/weather-cache";

const TORONTO = getCityBySlug("toronto")!;

const SAMPLE_FORECAST: NormalizedForecast = {
  citySlug: "toronto",
  timezone: "America/Toronto",
  hourly: [],
  daily: [],
};

function createMemoryStore(initial: WeatherCacheRow | null = null): WeatherCacheStore {
  let row = initial;
  return {
    async get() {
      return row;
    },
    async upsert(city, forecast, fetchedAt, expiresAt) {
      row = {
        city_slug: city.slug,
        forecast_json: forecast,
        fetched_at: fetchedAt,
        expires_at: expiresAt,
      };
    },
  };
}

describe("getCachedOrLiveForecast", () => {
  it("returns fresh Supabase cache without calling Open-Meteo", async () => {
    const now = new Date("2026-11-30T15:00:00Z");
    const store = createMemoryStore({
      city_slug: "toronto",
      forecast_json: SAMPLE_FORECAST,
      fetched_at: "2026-11-30T14:30:00.000Z",
      expires_at: "2026-11-30T15:30:00.000Z",
    });
    const fetchForecast = vi.fn();

    const result = await getCachedOrLiveForecast(TORONTO, {
      now,
      store,
      fetchForecast,
    });

    expect(fetchForecast).not.toHaveBeenCalled();
    expect(result.cache.source).toBe("cache");
    expect(result.cache.isStale).toBe(false);
  });

  it("calls Open-Meteo and updates cache when expired", async () => {
    const now = new Date("2026-11-30T16:00:00Z");
    const store = createMemoryStore({
      city_slug: "toronto",
      forecast_json: SAMPLE_FORECAST,
      fetched_at: "2026-11-30T14:00:00.000Z",
      expires_at: "2026-11-30T15:00:00.000Z",
    });
    const fetchForecast = vi.fn().mockResolvedValue(SAMPLE_FORECAST);

    const result = await getCachedOrLiveForecast(TORONTO, {
      now,
      ttlMs: 3_600_000,
      store,
      fetchForecast,
    });

    expect(fetchForecast).toHaveBeenCalledTimes(1);
    expect(result.cache.source).toBe("live");
    expect(result.cache.expiresAt).toBe("2026-11-30T17:00:00.000Z");
  });

  it("falls back to stale cache when Open-Meteo fails", async () => {
    const now = new Date("2026-11-30T16:00:00Z");
    const store = createMemoryStore({
      city_slug: "toronto",
      forecast_json: SAMPLE_FORECAST,
      fetched_at: "2026-11-30T14:00:00.000Z",
      expires_at: "2026-11-30T15:00:00.000Z",
    });
    const fetchForecast = vi.fn().mockRejectedValue(new Error("Upstream 503"));

    const result = await getCachedOrLiveForecast(TORONTO, {
      now,
      store,
      fetchForecast,
    });

    expect(result.cache.source).toBe("stale_cache");
    expect(result.cache.isStale).toBe(true);
    expect(result.cache.warning).toContain("temporarily unavailable");
  });

  it("throws WeatherUnavailableError when Open-Meteo fails and no cache exists", async () => {
    const store = createMemoryStore(null);
    const fetchForecast = vi.fn().mockRejectedValue(new Error("Network error"));

    await expect(
      getCachedOrLiveForecast(TORONTO, {
        now: new Date("2026-11-30T16:00:00Z"),
        store,
        fetchForecast,
      })
    ).rejects.toBeInstanceOf(WeatherUnavailableError);
  });

  it("bypasses fresh cache on forceRefresh after 60s cooldown", async () => {
    const now = new Date("2026-11-30T15:05:00Z");
    const store = createMemoryStore({
      city_slug: "toronto",
      forecast_json: SAMPLE_FORECAST,
      fetched_at: "2026-11-30T15:00:00.000Z",
      expires_at: "2026-11-30T16:00:00.000Z",
    });
    const fetchForecast = vi.fn().mockResolvedValue(SAMPLE_FORECAST);

    const result = await getCachedOrLiveForecast(TORONTO, {
      now,
      forceRefresh: true,
      store,
      fetchForecast,
    });

    expect(fetchForecast).toHaveBeenCalledTimes(1);
    expect(result.cache.source).toBe("live");
  });
});
