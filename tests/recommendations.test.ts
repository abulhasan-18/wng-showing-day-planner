import { describe, expect, it } from "vitest";
import {
  buildPlannerSchedule,
  evaluateSlot,
  TIME_SLOTS,
} from "@/lib/recommendations";
import type { HourlyWeatherPoint, NormalizedForecast } from "@/lib/types";

function makeHour(
  time: string,
  overrides: Partial<HourlyWeatherPoint> = {}
): HourlyWeatherPoint {
  return {
    time,
    temperatureC: 12,
    feelsLikeC: 12,
    precipProb: 5,
    precipMm: 0,
    snowfallCm: 0,
    weatherCode: 1,
    windKmh: 10,
    gustKmh: 16,
    cloudCover: 20,
    visibilityM: 20000,
    isDay: true,
    ...overrides,
  };
}

describe("evaluateSlot", () => {
  it("rates dry, mild, light-wind bright daylight as good", () => {
    const hours = [
      makeHour("2026-12-01T12:00", { temperatureC: 12, feelsLikeC: 12 }),
      makeHour("2026-12-01T13:00", { temperatureC: 13, feelsLikeC: 13 }),
    ];

    const result = evaluateSlot(hours, "2026-12-01", TIME_SLOTS[1], {
      todayDateStr: "2026-11-30",
      sunsetIso: "2026-12-01T16:42",
    });

    expect(result.rating).toBe("good");
    expect(result.score).toBeGreaterThanOrEqual(90);
    expect(result.reason).toContain("Dry");
    expect(result.reason).toContain("light wind");
    expect(result.reason).toContain("bright daylight");
  });

  it("rates heavy rain and strong gusts as bad", () => {
    const hours = [
      makeHour("2026-12-01T14:00", {
        temperatureC: 7,
        feelsLikeC: 4,
        precipProb: 85,
        precipMm: 3.2,
        weatherCode: 63,
        windKmh: 34,
        gustKmh: 52,
        cloudCover: 95,
      }),
      makeHour("2026-12-01T15:00", {
        temperatureC: 6,
        feelsLikeC: 3,
        precipProb: 80,
        precipMm: 2.0,
        weatherCode: 63,
        windKmh: 30,
        gustKmh: 48,
        cloudCover: 95,
      }),
    ];

    const result = evaluateSlot(hours, "2026-12-01", TIME_SLOTS[2], {
      todayDateStr: "2026-11-30",
      sunsetIso: "2026-12-01T16:42",
    });

    expect(result.rating).toBe("bad");
    expect(result.score).toBeLessThan(50);
    expect(result.reason).toContain("Rain");
    expect(result.reason).toContain("strong gusts");
  });

  it("rates snow near freezing as bad and warns about slippery walkways", () => {
    const hours = [
      makeHour("2026-12-02T10:00", {
        temperatureC: 0,
        feelsLikeC: -5,
        precipProb: 75,
        precipMm: 1.4,
        snowfallCm: 1.2,
        weatherCode: 73,
        windKmh: 22,
        gustKmh: 34,
        cloudCover: 100,
      }),
      makeHour("2026-12-02T11:00", {
        temperatureC: 1,
        feelsLikeC: -4,
        precipProb: 70,
        precipMm: 1.0,
        snowfallCm: 0.8,
        weatherCode: 73,
        windKmh: 20,
        gustKmh: 30,
        cloudCover: 100,
      }),
    ];

    const result = evaluateSlot(hours, "2026-12-02", TIME_SLOTS[0], {
      todayDateStr: "2026-11-30",
      sunsetIso: "2026-12-02T16:42",
    });

    expect(result.rating).toBe("bad");
    expect(result.reason).toContain("Snow");
    expect(result.reason).toContain("slippery walkways");
  });

  it("penalizes late afternoon slots that fall mostly after sunset in Toronto winter", () => {
    const midday = evaluateSlot(
      [
        makeHour("2026-12-01T12:00", { temperatureC: 10, feelsLikeC: 10, isDay: true }),
        makeHour("2026-12-01T13:00", { temperatureC: 10, feelsLikeC: 10, isDay: true }),
      ],
      "2026-12-01",
      TIME_SLOTS[1],
      { todayDateStr: "2026-11-30", sunsetIso: "2026-12-01T16:42" }
    );

    const lateAfternoon = evaluateSlot(
      [
        makeHour("2026-12-01T16:00", { temperatureC: 10, feelsLikeC: 10, isDay: true }),
        makeHour("2026-12-01T17:00", { temperatureC: 10, feelsLikeC: 10, isDay: false }),
      ],
      "2026-12-01",
      TIME_SLOTS[3],
      { todayDateStr: "2026-11-30", sunsetIso: "2026-12-01T16:42" }
    );

    expect(midday.score).toBeGreaterThan(lateAfternoon.score);
    expect(lateAfternoon.isDaylight).toBe(false);
    expect(lateAfternoon.reason).toContain("sunset");
  });

  it("penalizes bitter cold even when dry", () => {
    const hours = [
      makeHour("2026-12-03T12:00", { temperatureC: -14, feelsLikeC: -22 }),
      makeHour("2026-12-03T13:00", { temperatureC: -13, feelsLikeC: -21 }),
    ];

    const result = evaluateSlot(hours, "2026-12-03", TIME_SLOTS[1], {
      todayDateStr: "2026-11-30",
      sunsetIso: "2026-12-03T16:41",
    });

    expect(result.score).toBeLessThan(75);
    expect(result.reason).toContain("feels like -21°C");
  });
});

describe("buildPlannerSchedule", () => {
  it("excludes past slots for today in Toronto time and ranks upcoming slots best to worst", () => {
    const forecast: NormalizedForecast = {
      citySlug: "toronto",
      timezone: "America/Toronto",
      daily: [
        {
          date: "2026-11-30",
          weatherCode: 2,
          tempMaxC: 6,
          tempMinC: 1,
          precipSumMm: 0,
          precipProbMax: 15,
          windMaxKmh: 12,
          gustMaxKmh: 20,
          sunrise: "2026-11-30T07:30",
          sunset: "2026-11-30T16:42",
        },
        {
          date: "2026-12-01",
          weatherCode: 0,
          tempMaxC: 14,
          tempMinC: 4,
          precipSumMm: 0,
          precipProbMax: 5,
          windMaxKmh: 9,
          gustMaxKmh: 14,
          sunrise: "2026-12-01T07:31",
          sunset: "2026-12-01T16:42",
        },
      ],
      hourly: [
        // Day 1 (Nov 30): 10_12 and 12_14 will be in the past at 1:15 PM Toronto time
        makeHour("2026-11-30T10:00", { temperatureC: 5, feelsLikeC: 3 }),
        makeHour("2026-11-30T11:00", { temperatureC: 5, feelsLikeC: 3 }),
        makeHour("2026-11-30T12:00", { temperatureC: 6, feelsLikeC: 4 }),
        makeHour("2026-11-30T13:00", { temperatureC: 6, feelsLikeC: 4 }),
        makeHour("2026-11-30T14:00", { temperatureC: 6, feelsLikeC: 4 }),
        makeHour("2026-11-30T15:00", { temperatureC: 5, feelsLikeC: 3 }),
        makeHour("2026-11-30T16:00", { temperatureC: 4, feelsLikeC: 2, isDay: true }),
        makeHour("2026-11-30T17:00", { temperatureC: 3, feelsLikeC: 1, isDay: false }),
        // Day 2 (Dec 1): 12_14 is warmest and brightest, 16_18 is after sunset
        makeHour("2026-12-01T10:00", { temperatureC: 10, feelsLikeC: 10 }),
        makeHour("2026-12-01T11:00", { temperatureC: 11, feelsLikeC: 11 }),
        makeHour("2026-12-01T12:00", { temperatureC: 14, feelsLikeC: 14, cloudCover: 10 }),
        makeHour("2026-12-01T13:00", { temperatureC: 14, feelsLikeC: 14, cloudCover: 10 }),
        makeHour("2026-12-01T14:00", { temperatureC: 13, feelsLikeC: 13, cloudCover: 25 }),
        makeHour("2026-12-01T15:00", { temperatureC: 12, feelsLikeC: 12, cloudCover: 25 }),
        makeHour("2026-12-01T16:00", { temperatureC: 9, feelsLikeC: 9, isDay: true }),
        makeHour("2026-12-01T17:00", { temperatureC: 8, feelsLikeC: 8, isDay: false }),
      ],
    };

    // 1:15 PM EST on Nov 30, 2026 == 18:15 UTC
    const nowUtc = new Date("2026-11-30T18:15:00Z");
    const schedule = buildPlannerSchedule(forecast, nowUtc);

    expect(schedule.torontoNow.dateStr).toBe("2026-11-30");
    expect(schedule.torontoNow.hour).toBe(13);

    // 2 remaining slots on Nov 30 + 4 slots on Dec 1 = 6 upcoming ranked slots
    expect(schedule.allSlots).toHaveLength(8);
    expect(schedule.rankedSlots).toHaveLength(6);

    // Top ranked slot should be Dec 1, 12-2 PM (14°C, dry, bright daylight)
    expect(schedule.rankedSlots[0].id).toBe("2026-12-01:12_14");

    // Scores should be strictly descending or equal
    for (let i = 1; i < schedule.rankedSlots.length; i++) {
      expect(schedule.rankedSlots[i - 1].score).toBeGreaterThanOrEqual(
        schedule.rankedSlots[i].score
      );
    }
  });
});
