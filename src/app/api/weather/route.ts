import { NextRequest, NextResponse } from "next/server";
import { DEFAULT_CITY_SLUG, getCityBySlug } from "@/lib/cities";
import { buildPlannerSchedule } from "@/lib/recommendations";
import {
  getCachedOrLiveForecast,
  WeatherUnavailableError,
} from "@/lib/weather-cache";
import type { CityPlannerResponse } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const cityParam = searchParams.get("city") ?? DEFAULT_CITY_SLUG;
  const forceRefresh = searchParams.get("refresh") === "true";

  const city = getCityBySlug(cityParam);
  if (!city) {
    return NextResponse.json(
      {
        error:
          "Unsupported city selected. Please choose Toronto, Mississauga, Brampton, Vaughan, Oakville, or Milton.",
      },
      { status: 400 }
    );
  }

  try {
    const { forecast, cache } = await getCachedOrLiveForecast(city, {
      forceRefresh,
    });
    const schedule = buildPlannerSchedule(forecast);

    const payload: CityPlannerResponse = {
      city,
      torontoNow: {
        dateStr: schedule.torontoNow.dateStr,
        timeLabel: schedule.torontoNow.timeLabel,
        hour: schedule.torontoNow.hour,
      },
      cache,
      days: schedule.days,
      rankedSlots: schedule.rankedSlots,
      allSlots: schedule.allSlots,
    };

    return NextResponse.json(payload, { status: 200 });
  } catch (err) {
    if (err instanceof WeatherUnavailableError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }

    console.error("Unexpected /api/weather error:", err);
    return NextResponse.json(
      {
        error:
          "We could not load the weather forecast right now. Please try again shortly.",
      },
      { status: 503 }
    );
  }
}
