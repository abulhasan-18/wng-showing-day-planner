import { describe, expect, it } from "vitest";
import {
  createShowingInputSchema,
  evaluateShowingForecastTrend,
} from "@/lib/showings-logic";
import type { EvaluatedSlot } from "@/lib/types";

function makeSlot(overrides: Partial<EvaluatedSlot> = {}): EvaluatedSlot {
  return {
    id: "2026-12-02:12_14",
    date: "2026-12-02",
    dayLabel: "Wed, Dec 2",
    slotId: "12_14",
    slotLabel: "12–2 PM",
    startHour: 12,
    endHour: 14,
    score: 88,
    rating: "good",
    reason: "Dry and 11°C, light wind",
    tempC: 11,
    feelsLikeC: 11,
    precipProb: 10,
    precipMm: 0,
    snowfallCm: 0,
    windKmh: 10,
    gustKmh: 16,
    cloudCover: 25,
    weatherCode: 1,
    weatherLabel: "Mainly clear",
    weatherIcon: "partly-cloudy",
    isDaylight: true,
    sunsetLabel: "4:42 PM",
    isPast: false,
    ...overrides,
  };
}

describe("evaluateShowingForecastTrend", () => {
  it("flags when a showing booked during good weather turns bad", () => {
    const result = evaluateShowingForecastTrend({
      bookedRating: "good",
      bookedScore: 90,
      currentSlot: makeSlot({
        rating: "bad",
        score: 32,
        reason: "Rain (85%) and 5°C, strong gusts (48 km/h)",
      }),
    });

    expect(result.forecastTrend).toBe("turned_bad");
    expect(result.flagMessage).toContain("turned bad since booking");
    expect(result.flagMessage).toContain("was Good");
  });

  it("flags when a showing booked during fair weather turns bad", () => {
    const result = evaluateShowingForecastTrend({
      bookedRating: "fair",
      bookedScore: 65,
      currentSlot: makeSlot({
        rating: "bad",
        score: 40,
        reason: "Snow (70%) and 0°C, slippery walkways",
      }),
    });

    expect(result.forecastTrend).toBe("turned_bad");
    expect(result.flagMessage).toContain("was Fair");
  });

  it("flags already_bad when booked during bad weather and still bad", () => {
    const result = evaluateShowingForecastTrend({
      bookedRating: "bad",
      bookedScore: 38,
      currentSlot: makeSlot({ rating: "bad", score: 35 }),
    });

    expect(result.forecastTrend).toBe("already_bad");
    expect(result.flagMessage).toContain("remains Bad");
  });

  it("flags worsened when forecast drops from good to fair", () => {
    const result = evaluateShowingForecastTrend({
      bookedRating: "good",
      bookedScore: 88,
      currentSlot: makeSlot({ rating: "fair", score: 62 }),
    });

    expect(result.forecastTrend).toBe("worsened");
    expect(result.flagMessage).toContain("was Good, now Fair");
  });

  it("marks on_track when forecast stays good", () => {
    const result = evaluateShowingForecastTrend({
      bookedRating: "good",
      bookedScore: 86,
      currentSlot: makeSlot({ rating: "good", score: 89 }),
    });

    expect(result.forecastTrend).toBe("on_track");
    expect(result.flagMessage).toBeNull();
  });

  it("returns unavailable when currentSlot is null", () => {
    const result = evaluateShowingForecastTrend({
      bookedRating: "good",
      bookedScore: 86,
      currentSlot: null,
    });

    expect(result.forecastTrend).toBe("unavailable");
    expect(result.flagMessage).toBeNull();
  });
});

describe("createShowingInputSchema", () => {
  it("accepts valid GTA showing payloads", () => {
    const parsed = createShowingInputSchema.parse({
      citySlug: "Mississauga",
      propertyAddress: "145 Lakeshore Rd E, Mississauga",
      showingDate: "2026-12-02",
      timeSlot: "12_14",
      agentName: "Maya Patel",
    });

    expect(parsed.citySlug).toBe("mississauga");
  });

  it("rejects unsupported cities and invalid time slots", () => {
    const result = createShowingInputSchema.safeParse({
      citySlug: "ottawa",
      propertyAddress: "100 Sussex Dr",
      showingDate: "2026-12-02",
      timeSlot: "18_20",
      agentName: "A",
    });

    expect(result.success).toBe(false);
  });
});
