export type CitySlug =
  | "toronto"
  | "mississauga"
  | "brampton"
  | "vaughan"
  | "oakville"
  | "milton";

export interface GtaCity {
  slug: CitySlug;
  name: string;
  region: string;
  latitude: number;
  longitude: number;
}

export type TimeSlotId = "10_12" | "12_14" | "14_16" | "16_18";

export interface TimeSlotDefinition {
  id: TimeSlotId;
  label: string;
  shortLabel: string;
  startHour: number;
  endHour: number;
}

export type ShowingRating = "good" | "fair" | "bad";

export type WeatherIconKind =
  | "clear"
  | "partly-cloudy"
  | "cloudy"
  | "fog"
  | "drizzle"
  | "rain"
  | "freezing-rain"
  | "snow"
  | "thunderstorm";

export interface HourlyWeatherPoint {
  time: string; // e.g. "2026-11-30T10:00" in America/Toronto
  temperatureC: number;
  feelsLikeC: number;
  precipProb: number;
  precipMm: number;
  snowfallCm: number;
  weatherCode: number;
  windKmh: number;
  gustKmh: number;
  cloudCover: number;
  visibilityM: number;
  isDay: boolean;
}

export interface DailyWeatherRaw {
  date: string; // YYYY-MM-DD
  weatherCode: number;
  tempMaxC: number;
  tempMinC: number;
  precipSumMm: number;
  precipProbMax: number;
  windMaxKmh: number;
  gustMaxKmh: number;
  sunrise: string;
  sunset: string;
}

export interface NormalizedForecast {
  citySlug: CitySlug;
  timezone: string;
  hourly: HourlyWeatherPoint[];
  daily: DailyWeatherRaw[];
}

export interface EvaluatedSlot {
  id: string; // `${date}:${slotId}`
  date: string;
  dayLabel: string;
  slotId: TimeSlotId;
  slotLabel: string;
  startHour: number;
  endHour: number;
  score: number;
  rating: ShowingRating;
  reason: string;
  tempC: number;
  feelsLikeC: number;
  precipProb: number;
  precipMm: number;
  snowfallCm: number;
  windKmh: number;
  gustKmh: number;
  cloudCover: number;
  weatherCode: number;
  weatherLabel: string;
  weatherIcon: WeatherIconKind;
  isDaylight: boolean;
  sunsetLabel: string | null;
  isPast: boolean;
}

export interface DayOutlook {
  date: string;
  dayLabel: string;
  shortDayLabel: string;
  tempMaxC: number;
  tempMinC: number;
  precipProbMax: number;
  precipSumMm: number;
  windMaxKmh: number;
  gustMaxKmh: number;
  weatherCode: number;
  weatherLabel: string;
  weatherIcon: WeatherIconKind;
  sunriseLabel: string;
  sunsetLabel: string;
  bestSlot: EvaluatedSlot | null;
  slots: EvaluatedSlot[];
}

export interface CityPlannerResponse {
  city: GtaCity;
  torontoNow: {
    dateStr: string;
    timeLabel: string;
    hour: number;
  };
  cache: {
    source: "cache" | "live" | "stale_cache";
    fetchedAt: string;
    expiresAt: string;
    isStale: boolean;
    warning?: string;
  };
  days: DayOutlook[];
  rankedSlots: EvaluatedSlot[];
  allSlots: EvaluatedSlot[];
}

export type ForecastTrend =
  | "turned_bad"
  | "worsened"
  | "already_bad"
  | "on_track"
  | "improved"
  | "unavailable";

export interface SavedShowingRecord {
  id: string;
  citySlug: CitySlug;
  cityName: string;
  propertyAddress: string;
  showingDate: string;
  dayLabel: string;
  timeSlot: TimeSlotId;
  timeSlotLabel: string;
  agentName: string;
  bookedRating: ShowingRating;
  bookedScore: number;
  bookedSummary: string;
  bookedTempC: number | null;
  bookedPrecipProb: number | null;
  createdAt: string;
  currentForecast: {
    score: number;
    rating: ShowingRating;
    reason: string;
    tempC: number;
    precipProb: number;
    windKmh: number;
    weatherLabel: string;
    weatherIcon: WeatherIconKind;
  } | null;
  forecastTrend: ForecastTrend;
  flagMessage: string | null;
}
