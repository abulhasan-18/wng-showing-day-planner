import { z } from "zod";
import { TORONTO_TIMEZONE } from "./toronto-time";
import type {
  DailyWeatherRaw,
  GtaCity,
  HourlyWeatherPoint,
  NormalizedForecast,
  WeatherIconKind,
} from "./types";

const OPEN_METEO_ENDPOINT = "https://api.open-meteo.com/v1/forecast";

const openMeteoResponseSchema = z.object({
  timezone: z.string(),
  hourly: z.object({
    time: z.array(z.string()),
    temperature_2m: z.array(z.number().nullable()),
    apparent_temperature: z.array(z.number().nullable()),
    precipitation_probability: z.array(z.number().nullable()),
    precipitation: z.array(z.number().nullable()),
    snowfall: z.array(z.number().nullable()),
    weather_code: z.array(z.number().nullable()),
    wind_speed_10m: z.array(z.number().nullable()),
    wind_gusts_10m: z.array(z.number().nullable()),
    cloud_cover: z.array(z.number().nullable()),
    visibility: z.array(z.number().nullable()),
    is_day: z.array(z.number().nullable()),
  }),
  daily: z.object({
    time: z.array(z.string()),
    weather_code: z.array(z.number().nullable()),
    temperature_2m_max: z.array(z.number().nullable()),
    temperature_2m_min: z.array(z.number().nullable()),
    precipitation_sum: z.array(z.number().nullable()),
    precipitation_probability_max: z.array(z.number().nullable()),
    wind_speed_10m_max: z.array(z.number().nullable()),
    wind_gusts_10m_max: z.array(z.number().nullable()),
    sunrise: z.array(z.string()),
    sunset: z.array(z.string()),
  }),
});

export interface WmoDescription {
  label: string;
  icon: WeatherIconKind;
  severity: number; // Higher means worse for showings when choosing worst code in a window
}

const WMO_DESCRIPTIONS: Record<number, WmoDescription> = {
  0: { label: "Clear sky", icon: "clear", severity: 0 },
  1: { label: "Mainly clear", icon: "partly-cloudy", severity: 1 },
  2: { label: "Partly cloudy", icon: "partly-cloudy", severity: 2 },
  3: { label: "Overcast", icon: "cloudy", severity: 3 },
  45: { label: "Fog", icon: "fog", severity: 5 },
  48: { label: "Freezing fog", icon: "fog", severity: 6 },
  51: { label: "Light drizzle", icon: "drizzle", severity: 7 },
  53: { label: "Drizzle", icon: "drizzle", severity: 8 },
  55: { label: "Dense drizzle", icon: "drizzle", severity: 9 },
  56: { label: "Light freezing drizzle", icon: "freezing-rain", severity: 14 },
  57: { label: "Freezing drizzle", icon: "freezing-rain", severity: 15 },
  61: { label: "Light rain", icon: "rain", severity: 10 },
  63: { label: "Moderate rain", icon: "rain", severity: 13 },
  65: { label: "Heavy rain", icon: "rain", severity: 17 },
  66: { label: "Light freezing rain", icon: "freezing-rain", severity: 16 },
  67: { label: "Freezing rain", icon: "freezing-rain", severity: 18 },
  71: { label: "Light snow", icon: "snow", severity: 11 },
  73: { label: "Moderate snow", icon: "snow", severity: 14 },
  75: { label: "Heavy snow", icon: "snow", severity: 17 },
  77: { label: "Snow grains", icon: "snow", severity: 10 },
  80: { label: "Light showers", icon: "rain", severity: 9 },
  81: { label: "Rain showers", icon: "rain", severity: 12 },
  82: { label: "Heavy showers", icon: "rain", severity: 16 },
  85: { label: "Snow showers", icon: "snow", severity: 13 },
  86: { label: "Heavy snow showers", icon: "snow", severity: 17 },
  95: { label: "Thunderstorm", icon: "thunderstorm", severity: 19 },
  96: { label: "Thunderstorm with hail", icon: "thunderstorm", severity: 20 },
  99: { label: "Severe thunderstorm", icon: "thunderstorm", severity: 21 },
};

/** Maps a WMO weather code to a human-readable label, icon kind, and severity rank. */
export function describeWmoCode(code: number): WmoDescription {
  return (
    WMO_DESCRIPTIONS[code] ?? {
      label: "Mixed conditions",
      icon: "cloudy",
      severity: 4,
    }
  );
}

/** Builds the Open-Meteo Forecast API URL for a GTA city in Toronto time. */
export function buildOpenMeteoUrl(city: GtaCity): string {
  const params = new URLSearchParams({
    latitude: String(city.latitude),
    longitude: String(city.longitude),
    hourly: [
      "temperature_2m",
      "apparent_temperature",
      "precipitation_probability",
      "precipitation",
      "snowfall",
      "weather_code",
      "wind_speed_10m",
      "wind_gusts_10m",
      "cloud_cover",
      "visibility",
      "is_day",
    ].join(","),
    daily: [
      "weather_code",
      "temperature_2m_max",
      "temperature_2m_min",
      "precipitation_sum",
      "precipitation_probability_max",
      "wind_speed_10m_max",
      "wind_gusts_10m_max",
      "sunrise",
      "sunset",
    ].join(","),
    timezone: TORONTO_TIMEZONE,
    forecast_days: "7",
  });

  return `${OPEN_METEO_ENDPOINT}?${params.toString()}`;
}

/** Fetches and normalizes a 7-day forecast from Open-Meteo with strict timeout & validation. */
export async function fetchOpenMeteoForecast(
  city: GtaCity,
  options?: { timeoutMs?: number; fetchFn?: typeof fetch }
): Promise<NormalizedForecast> {
  const timeoutMs = options?.timeoutMs ?? 8000;
  const fetchFn = options?.fetchFn ?? fetch;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchFn(buildOpenMeteoUrl(city), {
      signal: controller.signal,
      cache: "no-store",
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      throw new Error(`Open-Meteo returned HTTP ${response.status}`);
    }

    const raw = await response.json();
    const parsed = openMeteoResponseSchema.parse(raw);

    const hourly: HourlyWeatherPoint[] = parsed.hourly.time.map((time, i) => ({
      time,
      temperatureC: parsed.hourly.temperature_2m[i] ?? 0,
      feelsLikeC: parsed.hourly.apparent_temperature[i] ?? 0,
      precipProb: parsed.hourly.precipitation_probability[i] ?? 0,
      precipMm: parsed.hourly.precipitation[i] ?? 0,
      snowfallCm: parsed.hourly.snowfall[i] ?? 0,
      weatherCode: parsed.hourly.weather_code[i] ?? 0,
      windKmh: parsed.hourly.wind_speed_10m[i] ?? 0,
      gustKmh: parsed.hourly.wind_gusts_10m[i] ?? 0,
      cloudCover: parsed.hourly.cloud_cover[i] ?? 50,
      visibilityM: parsed.hourly.visibility[i] ?? 10000,
      isDay: (parsed.hourly.is_day[i] ?? 1) === 1,
    }));

    const daily: DailyWeatherRaw[] = parsed.daily.time.map((date, i) => ({
      date,
      weatherCode: parsed.daily.weather_code[i] ?? 0,
      tempMaxC: parsed.daily.temperature_2m_max[i] ?? 0,
      tempMinC: parsed.daily.temperature_2m_min[i] ?? 0,
      precipSumMm: parsed.daily.precipitation_sum[i] ?? 0,
      precipProbMax: parsed.daily.precipitation_probability_max[i] ?? 0,
      windMaxKmh: parsed.daily.wind_speed_10m_max[i] ?? 0,
      gustMaxKmh: parsed.daily.wind_gusts_10m_max[i] ?? 0,
      sunrise: parsed.daily.sunrise[i] ?? "",
      sunset: parsed.daily.sunset[i] ?? "",
    }));

    return {
      citySlug: city.slug,
      timezone: parsed.timezone,
      hourly,
      daily,
    };
  } finally {
    clearTimeout(timeout);
  }
}
