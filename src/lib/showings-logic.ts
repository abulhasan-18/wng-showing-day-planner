import { z } from "zod";
import { isValidCitySlug } from "./cities";
import { getTimeSlotDefinition } from "./recommendations";
import type {
  CitySlug,
  EvaluatedSlot,
  ForecastTrend,
  ShowingRating,
  TimeSlotId,
} from "./types";

export const createShowingInputSchema = z.object({
  citySlug: z
    .string()
    .trim()
    .toLowerCase()
    .refine(isValidCitySlug, "Please select a valid GTA city"),
  propertyAddress: z
    .string()
    .trim()
    .min(3, "Property address must be at least 3 characters")
    .max(200, "Property address must be 200 characters or fewer"),
  showingDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Showing date must be YYYY-MM-DD"),
  timeSlot: z.enum(["10_12", "12_14", "14_16", "16_18"]),
  agentName: z
    .string()
    .trim()
    .min(2, "Agent name must be at least 2 characters")
    .max(100, "Agent name must be 100 characters or fewer"),
});

export type CreateShowingInput = z.infer<typeof createShowingInputSchema>;

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/**
 * Compares a showing's originally booked forecast rating against the latest
 * forecast for that (city, date, time slot) and flags degradations clearly.
 */
export function evaluateShowingForecastTrend(params: {
  bookedRating: ShowingRating;
  bookedScore: number;
  currentSlot: EvaluatedSlot | null;
}): {
  forecastTrend: ForecastTrend;
  flagMessage: string | null;
} {
  const { bookedRating, currentSlot } = params;

  if (!currentSlot) {
    return {
      forecastTrend: "unavailable",
      flagMessage: null,
    };
  }

  if (currentSlot.rating === "bad" && bookedRating !== "bad") {
    return {
      forecastTrend: "turned_bad",
      flagMessage: `Forecast turned bad since booking (was ${capitalize(bookedRating)}, now Bad: ${currentSlot.reason})`,
    };
  }

  if (currentSlot.rating === "bad" && bookedRating === "bad") {
    return {
      forecastTrend: "already_bad",
      flagMessage: `Forecast remains Bad (${currentSlot.reason})`,
    };
  }

  if (bookedRating === "good" && currentSlot.rating === "fair") {
    return {
      forecastTrend: "worsened",
      flagMessage: `Forecast worsened since booking (was Good, now Fair: ${currentSlot.reason})`,
    };
  }

  if (
    (bookedRating === "bad" && currentSlot.rating !== "bad") ||
    (bookedRating === "fair" && currentSlot.rating === "good")
  ) {
    return {
      forecastTrend: "improved",
      flagMessage: null,
    };
  }

  return {
    forecastTrend: "on_track",
    flagMessage: null,
  };
}

export function formatShowingTimeSlotLabel(slotId: TimeSlotId): string {
  return getTimeSlotDefinition(slotId)?.label ?? slotId;
}

export function normalizeCitySlug(slug: string): CitySlug {
  return slug.trim().toLowerCase() as CitySlug;
}
