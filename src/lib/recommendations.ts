import { describeWmoCode } from "./open-meteo";
import {
  formatDayLabel,
  formatLocalIsoClock,
  formatShortDayLabel,
  getTorontoNowParts,
  isSlotStartPassed,
  type TorontoNowParts,
} from "./toronto-time";
import type {
  DailyWeatherRaw,
  DayOutlook,
  EvaluatedSlot,
  HourlyWeatherPoint,
  NormalizedForecast,
  ShowingRating,
  TimeSlotDefinition,
  TimeSlotId,
} from "./types";

export const TIME_SLOTS: readonly TimeSlotDefinition[] = [
  { id: "10_12", label: "10 AM–12 PM", shortLabel: "10–12", startHour: 10, endHour: 12 },
  { id: "12_14", label: "12–2 PM", shortLabel: "12–2", startHour: 12, endHour: 14 },
  { id: "14_16", label: "2–4 PM", shortLabel: "2–4", startHour: 14, endHour: 16 },
  { id: "16_18", label: "4–6 PM", shortLabel: "4–6", startHour: 16, endHour: 18 },
] as const;

const SLOT_MAP = new Map<TimeSlotId, TimeSlotDefinition>(
  TIME_SLOTS.map((slot) => [slot.id, slot])
);

export function getTimeSlotDefinition(slotId: string): TimeSlotDefinition | null {
  return SLOT_MAP.get(slotId as TimeSlotId) ?? null;
}

const SEVERE_PRECIP_CODES = new Set([
  56, 57, 63, 65, 66, 67, 73, 75, 81, 82, 85, 86, 95, 96, 99,
]);
const LIGHT_PRECIP_CODES = new Set([51, 53, 55, 61, 71, 77, 80]);
const FREEZING_OR_SNOW_CODES = new Set([56, 57, 66, 67, 71, 73, 75, 77, 85, 86]);
const FOG_CODES = new Set([45, 48]);

function clampScore(score: number): number {
  return Math.max(0, Math.min(100, Math.round(score)));
}

export function scoreToRating(score: number): ShowingRating {
  if (score >= 75) return "good";
  if (score >= 50) return "fair";
  return "bad";
}

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function getTempComfortPenalty(tempC: number, feelsLikeC: number): number {
  // Use the harsher of actual air temperature and feels-like windchill/humidex
  const effective =
    tempC < 10 ? Math.min(tempC, feelsLikeC) : Math.max(tempC, feelsLikeC);

  if (effective >= 10 && effective <= 24) return 0;
  if ((effective >= 2 && effective < 10) || (effective > 24 && effective <= 28)) {
    return 5;
  }
  if ((effective >= -5 && effective < 2) || (effective > 28 && effective <= 32)) {
    return 14;
  }
  if (effective >= -15 && effective < -5) return 26;
  return 40;
}

interface ReasonContext {
  tempC: number;
  feelsLikeC: number;
  precipProb: number;
  precipMm: number;
  snowfallCm: number;
  windKmh: number;
  gustKmh: number;
  cloudCover: number;
  visibilityM: number;
  isDaylight: boolean;
  sunsetLabel: string | null;
  worstWmoCode: number;
}

function buildPlainEnglishReason(ctx: ReasonContext): string {
  const parts: string[] = [];
  const tempDisplay = `${Math.round(ctx.tempC)}°C`;

  // 1. Precipitation / sky lead
  if (ctx.worstWmoCode >= 95) {
    parts.push(`Thunderstorm risk (${ctx.precipProb}%) and ${tempDisplay}`);
  } else if (FREEZING_OR_SNOW_CODES.has(ctx.worstWmoCode) || ctx.snowfallCm >= 0.2) {
    const label =
      ctx.worstWmoCode === 66 || ctx.worstWmoCode === 67 || ctx.worstWmoCode === 56 || ctx.worstWmoCode === 57
        ? "Freezing rain"
        : "Snow";
    parts.push(`${label} (${ctx.precipProb}%) and ${tempDisplay}`);
  } else if (SEVERE_PRECIP_CODES.has(ctx.worstWmoCode) || ctx.precipMm >= 1.5) {
    parts.push(`Rain (${ctx.precipProb}%) and ${tempDisplay}`);
  } else if (
    LIGHT_PRECIP_CODES.has(ctx.worstWmoCode) ||
    ctx.precipMm >= 0.2 ||
    ctx.precipProb >= 55
  ) {
    const prefix = ctx.precipProb >= 55 ? "Rain likely" : "Light rain possible";
    parts.push(`${prefix} (${ctx.precipProb}%) and ${tempDisplay}`);
  } else if (FOG_CODES.has(ctx.worstWmoCode) || ctx.visibilityM < 2000) {
    parts.push(`Foggy and ${tempDisplay}`);
  } else {
    parts.push(`Dry and ${tempDisplay}`);
  }

  // 2. Wind / gusts
  if (ctx.gustKmh >= 45 || ctx.windKmh >= 32) {
    parts.push(`strong gusts (${Math.round(ctx.gustKmh)} km/h)`);
  } else if (ctx.gustKmh >= 30 || ctx.windKmh >= 20) {
    parts.push(`breezy (${Math.round(ctx.windKmh)} km/h wind)`);
  } else {
    parts.push("light wind");
  }

  // 3. Temperature extreme, slippery slush, or daylight/photo note
  const hasWetFreeze =
    ctx.tempC <= 2 &&
    (ctx.precipMm > 0 || ctx.snowfallCm > 0 || ctx.precipProb >= 45 || FREEZING_OR_SNOW_CODES.has(ctx.worstWmoCode));

  if (hasWetFreeze) {
    parts.push("slippery walkways");
  } else if (ctx.feelsLikeC <= -10) {
    parts.push(`feels like ${Math.round(ctx.feelsLikeC)}°C`);
  } else if (ctx.feelsLikeC >= 32) {
    parts.push(`humid (${Math.round(ctx.feelsLikeC)}°C feels like)`);
  } else if (!ctx.isDaylight) {
    parts.push(ctx.sunsetLabel ? `low light after ${ctx.sunsetLabel} sunset` : "low natural light");
  } else if (ctx.cloudCover <= 35 && ctx.precipMm < 0.2 && ctx.precipProb < 25) {
    parts.push("bright daylight");
  }

  return parts.join(", ");
}

/**
 * Evaluates a single 2-hour showing window using real estate suitability rules:
 * dryness, wind stability for signage/curb appeal, seasonal GTA temperature comfort,
 * and natural daylight for photos and interior brightness.
 */
export function evaluateSlot(
  slotHours: HourlyWeatherPoint[],
  dateStr: string,
  slot: TimeSlotDefinition,
  options: {
    todayDateStr: string;
    sunsetIso?: string;
    isPast?: boolean;
  }
): EvaluatedSlot {
  if (slotHours.length === 0) {
    return {
      id: `${dateStr}:${slot.id}`,
      date: dateStr,
      dayLabel: formatDayLabel(dateStr, options.todayDateStr),
      slotId: slot.id,
      slotLabel: slot.label,
      startHour: slot.startHour,
      endHour: slot.endHour,
      score: 0,
      rating: "bad",
      reason: "Hourly forecast unavailable for this window",
      tempC: 0,
      feelsLikeC: 0,
      precipProb: 0,
      precipMm: 0,
      snowfallCm: 0,
      windKmh: 0,
      gustKmh: 0,
      cloudCover: 100,
      weatherCode: 3,
      weatherLabel: "Unavailable",
      weatherIcon: "cloudy",
      isDaylight: false,
      sunsetLabel: options.sunsetIso ? formatLocalIsoClock(options.sunsetIso) : null,
      isPast: options.isPast ?? false,
    };
  }

  const count = slotHours.length;
  const avgTemp = slotHours.reduce((sum, h) => sum + h.temperatureC, 0) / count;
  const avgFeelsLike = slotHours.reduce((sum, h) => sum + h.feelsLikeC, 0) / count;
  const maxPrecipProb = Math.max(...slotHours.map((h) => h.precipProb));
  const totalPrecipMm = slotHours.reduce((sum, h) => sum + h.precipMm, 0);
  const totalSnowfallCm = slotHours.reduce((sum, h) => sum + h.snowfallCm, 0);
  const maxWindKmh = Math.max(...slotHours.map((h) => h.windKmh));
  const maxGustKmh = Math.max(...slotHours.map((h) => h.gustKmh));
  const avgCloudCover = slotHours.reduce((sum, h) => sum + h.cloudCover, 0) / count;
  const minVisibility = Math.min(...slotHours.map((h) => h.visibilityM));
  const daylightFraction = slotHours.filter((h) => h.isDay).length / count;

  // If sunset occurs before or within the first hour of the window (e.g. 4:42 PM in 4-6 PM),
  // most of the showing lacks natural daylight for photos and curb appeal.
  let sunsetBeforeMidSlot = false;
  if (options.sunsetIso && options.sunsetIso.includes("T")) {
    const [sh, sm] = (options.sunsetIso.split("T")[1] ?? "").split(":").map(Number);
    if (Number.isFinite(sh) && Number.isFinite(sm)) {
      const sunsetDecimalHour = sh + sm / 60;
      sunsetBeforeMidSlot = sunsetDecimalHour <= slot.startHour + 1;
    }
  }
  const isDaylight = daylightFraction >= 0.5 && !sunsetBeforeMidSlot;

  const worstHour = slotHours.reduce((worst, current) =>
    describeWmoCode(current.weatherCode).severity >
    describeWmoCode(worst.weatherCode).severity
      ? current
      : worst
  );
  const worstDesc = describeWmoCode(worstHour.weatherCode);

  let score = 100;

  // 1. Precipitation & storm risk (most impactful for muddy floors & turnout)
  if (worstHour.weatherCode >= 95) {
    score -= 65;
  } else if (
    worstHour.weatherCode === 56 ||
    worstHour.weatherCode === 57 ||
    worstHour.weatherCode === 66 ||
    worstHour.weatherCode === 67
  ) {
    score -= 62;
  } else if (SEVERE_PRECIP_CODES.has(worstHour.weatherCode) || totalPrecipMm >= 1.5 || totalSnowfallCm >= 1.0) {
    score -= 52;
  } else if (LIGHT_PRECIP_CODES.has(worstHour.weatherCode) || totalPrecipMm >= 0.2 || totalSnowfallCm >= 0.2) {
    score -= 32;
  }

  if (maxPrecipProb >= 70) {
    score -= 22;
  } else if (maxPrecipProb >= 45) {
    score -= 12;
  } else if (maxPrecipProb >= 25) {
    score -= 5;
  }

  // 2. Wind & gusts (affects A-frame signs, yard walk, door drafts)
  if (maxGustKmh >= 50 || maxWindKmh >= 35) {
    score -= 28;
  } else if (maxGustKmh >= 35 || maxWindKmh >= 24) {
    score -= 14;
  } else if (maxWindKmh >= 18) {
    score -= 5;
  }

  // 3. Seasonal Toronto temperature & slush/ice penalty
  score -= getTempComfortPenalty(avgTemp, avgFeelsLike);

  if (
    avgTemp <= 2 &&
    (totalPrecipMm > 0 || totalSnowfallCm > 0 || maxPrecipProb >= 45 || FREEZING_OR_SNOW_CODES.has(worstHour.weatherCode))
  ) {
    score -= 14;
  }

  // 4. Natural light, fog, and sky appeal
  if (FOG_CODES.has(worstHour.weatherCode) || minVisibility < 2000) {
    score -= 18;
  }
  if (!isDaylight) {
    score -= 12;
  }
  if (avgCloudCover >= 85) {
    score -= 4;
  } else if (avgCloudCover <= 35 && totalPrecipMm < 0.1 && maxPrecipProb < 20) {
    score += 4;
  }

  const finalScore = clampScore(score);
  const rating = scoreToRating(finalScore);
  const sunsetLabel = options.sunsetIso ? formatLocalIsoClock(options.sunsetIso) : null;

  const reason = buildPlainEnglishReason({
    tempC: avgTemp,
    feelsLikeC: avgFeelsLike,
    precipProb: maxPrecipProb,
    precipMm: totalPrecipMm,
    snowfallCm: totalSnowfallCm,
    windKmh: maxWindKmh,
    gustKmh: maxGustKmh,
    cloudCover: avgCloudCover,
    visibilityM: minVisibility,
    isDaylight,
    sunsetLabel,
    worstWmoCode: worstHour.weatherCode,
  });

  return {
    id: `${dateStr}:${slot.id}`,
    date: dateStr,
    dayLabel: formatDayLabel(dateStr, options.todayDateStr),
    slotId: slot.id,
    slotLabel: slot.label,
    startHour: slot.startHour,
    endHour: slot.endHour,
    score: finalScore,
    rating,
    reason,
    tempC: roundOneDecimal(avgTemp),
    feelsLikeC: roundOneDecimal(avgFeelsLike),
    precipProb: Math.round(maxPrecipProb),
    precipMm: roundOneDecimal(totalPrecipMm),
    snowfallCm: roundOneDecimal(totalSnowfallCm),
    windKmh: Math.round(maxWindKmh),
    gustKmh: Math.round(maxGustKmh),
    cloudCover: Math.round(avgCloudCover),
    weatherCode: worstHour.weatherCode,
    weatherLabel: worstDesc.label,
    weatherIcon: worstDesc.icon,
    isDaylight,
    sunsetLabel,
    isPast: options.isPast ?? false,
  };
}

function getHourFromLocalIso(isoTime: string): number {
  const hourStr = isoTime.split("T")[1]?.slice(0, 2);
  return Number(hourStr ?? -1);
}

/**
 * Transforms a normalized 7-day forecast into daily outlooks and ranked showing windows
 * calibrated to America/Toronto wall-clock time.
 */
export function buildPlannerSchedule(
  forecast: NormalizedForecast,
  now: Date = new Date()
): {
  torontoNow: TorontoNowParts;
  days: DayOutlook[];
  rankedSlots: EvaluatedSlot[];
  allSlots: EvaluatedSlot[];
} {
  const torontoNow = getTorontoNowParts(now);

  // Group hourly points by YYYY-MM-DD for O(1) lookup per day
  const hoursByDate = new Map<string, HourlyWeatherPoint[]>();
  for (const point of forecast.hourly) {
    const dateStr = point.time.slice(0, 10);
    const list = hoursByDate.get(dateStr) ?? [];
    list.push(point);
    hoursByDate.set(dateStr, list);
  }

  const days: DayOutlook[] = forecast.daily.map((day: DailyWeatherRaw) => {
    const dayHours = hoursByDate.get(day.date) ?? [];
    const dailyDesc = describeWmoCode(day.weatherCode);

    const slots: EvaluatedSlot[] = TIME_SLOTS.map((slot) => {
      const slotHours = dayHours.filter((h) => {
        const hour = getHourFromLocalIso(h.time);
        return hour >= slot.startHour && hour < slot.endHour;
      });
      const isPast = isSlotStartPassed(day.date, slot.startHour, torontoNow);

      return evaluateSlot(slotHours, day.date, slot, {
        todayDateStr: torontoNow.dateStr,
        sunsetIso: day.sunset,
        isPast,
      });
    });

    const candidateSlots = slots.filter((s) => !s.isPast);
    const pool = candidateSlots.length > 0 ? candidateSlots : slots;
    const bestSlot =
      [...pool].sort((a, b) => b.score - a.score || a.precipProb - b.precipProb)[0] ??
      null;

    return {
      date: day.date,
      dayLabel: formatDayLabel(day.date, torontoNow.dateStr),
      shortDayLabel: formatShortDayLabel(day.date, torontoNow.dateStr),
      tempMaxC: roundOneDecimal(day.tempMaxC),
      tempMinC: roundOneDecimal(day.tempMinC),
      precipProbMax: Math.round(day.precipProbMax),
      precipSumMm: roundOneDecimal(day.precipSumMm),
      windMaxKmh: Math.round(day.windMaxKmh),
      gustMaxKmh: Math.round(day.gustMaxKmh),
      weatherCode: day.weatherCode,
      weatherLabel: dailyDesc.label,
      weatherIcon: dailyDesc.icon,
      sunriseLabel: formatLocalIsoClock(day.sunrise),
      sunsetLabel: formatLocalIsoClock(day.sunset),
      bestSlot,
      slots,
    };
  });

  const allSlots = days.flatMap((d) => d.slots);
  const rankedSlots = allSlots
    .filter((s) => !s.isPast)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.precipProb !== b.precipProb) return a.precipProb - b.precipProb;
      if (a.cloudCover !== b.cloudCover) return a.cloudCover - b.cloudCover;
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return a.startHour - b.startHour;
    });

  return {
    torontoNow,
    days,
    rankedSlots,
    allSlots,
  };
}
