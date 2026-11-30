import { NextRequest, NextResponse } from "next/server";
import { getCityBySlug } from "@/lib/cities";
import {
  buildPlannerSchedule,
  getTimeSlotDefinition,
} from "@/lib/recommendations";
import {
  createShowingInputSchema,
  evaluateShowingForecastTrend,
  formatShowingTimeSlotLabel,
  normalizeCitySlug,
} from "@/lib/showings-logic";
import {
  getSupabaseServerClient,
  SupabaseConfigError,
} from "@/lib/supabase";
import {
  formatDayLabel,
  getTorontoNowParts,
  isSlotCompletelyOver,
} from "@/lib/toronto-time";
import type {
  CitySlug,
  EvaluatedSlot,
  SavedShowingRecord,
  ShowingRating,
  TimeSlotId,
} from "@/lib/types";
import { getCachedOrLiveForecast } from "@/lib/weather-cache";

export const dynamic = "force-dynamic";

interface DbShowingRow {
  id: string;
  city_slug: CitySlug;
  property_address: string;
  showing_date: string;
  time_slot: TimeSlotId;
  agent_name: string;
  booked_rating: ShowingRating;
  booked_score: number;
  booked_summary: string;
  booked_temp_c: number | null;
  booked_precip_prob: number | null;
  created_at: string;
}

async function getSlotsMapForCities(
  citySlugs: CitySlug[],
  now: Date
): Promise<Map<string, EvaluatedSlot>> {
  const slotMap = new Map<string, EvaluatedSlot>();

  await Promise.all(
    citySlugs.map(async (slug) => {
      const city = getCityBySlug(slug);
      if (!city) return;
      try {
        const { forecast } = await getCachedOrLiveForecast(city, { now });
        const schedule = buildPlannerSchedule(forecast, now);
        for (const slot of schedule.allSlots) {
          slotMap.set(`${slug}:${slot.date}:${slot.slotId}`, slot);
        }
      } catch (err) {
        // Keep saved showings functional even if weather lookup fails
        console.warn(`Could not enrich saved showings for ${slug}:`, err);
      }
    })
  );

  return slotMap;
}

function mapRowToSavedShowing(
  row: DbShowingRow,
  todayDateStr: string,
  currentSlot: EvaluatedSlot | null
): SavedShowingRecord {
  const city = getCityBySlug(row.city_slug);
  const { forecastTrend, flagMessage } = evaluateShowingForecastTrend({
    bookedRating: row.booked_rating,
    bookedScore: row.booked_score,
    currentSlot,
  });

  return {
    id: row.id,
    citySlug: row.city_slug,
    cityName: city?.name ?? row.city_slug,
    propertyAddress: row.property_address,
    showingDate: row.showing_date,
    dayLabel: formatDayLabel(row.showing_date, todayDateStr),
    timeSlot: row.time_slot,
    timeSlotLabel: formatShowingTimeSlotLabel(row.time_slot),
    agentName: row.agent_name,
    bookedRating: row.booked_rating,
    bookedScore: row.booked_score,
    bookedSummary: row.booked_summary,
    bookedTempC: row.booked_temp_c,
    bookedPrecipProb: row.booked_precip_prob,
    createdAt: row.created_at,
    currentForecast: currentSlot
      ? {
          score: currentSlot.score,
          rating: currentSlot.rating,
          reason: currentSlot.reason,
          tempC: currentSlot.tempC,
          precipProb: currentSlot.precipProb,
          windKmh: currentSlot.windKmh,
          weatherLabel: currentSlot.weatherLabel,
          weatherIcon: currentSlot.weatherIcon,
        }
      : null,
    forecastTrend,
    flagMessage,
  };
}

export async function GET() {
  try {
    const supabase = getSupabaseServerClient();
    const now = new Date();
    const torontoNow = getTorontoNowParts(now);

    const { data, error } = await supabase
      .from("saved_showings")
      .select(
        "id, city_slug, property_address, showing_date, time_slot, agent_name, booked_rating, booked_score, booked_summary, booked_temp_c, booked_precip_prob, created_at"
      )
      .gte("showing_date", torontoNow.dateStr)
      .order("showing_date", { ascending: true })
      .order("time_slot", { ascending: true })
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Supabase saved_showings query error:", error.message);
      return NextResponse.json(
        { error: "Unable to load saved showings right now." },
        { status: 500 }
      );
    }

    const upcomingRows = ((data ?? []) as DbShowingRow[]).filter((row) => {
      const slotDef = getTimeSlotDefinition(row.time_slot);
      if (!slotDef) return false;
      return !isSlotCompletelyOver(row.showing_date, slotDef.endHour, torontoNow);
    });

    const uniqueCities = Array.from(
      new Set(upcomingRows.map((row) => row.city_slug))
    );
    const slotMap = await getSlotsMapForCities(uniqueCities, now);

    const showings = upcomingRows.map((row) => {
      const currentSlot =
        slotMap.get(`${row.city_slug}:${row.showing_date}:${row.time_slot}`) ?? null;
      return mapRowToSavedShowing(row, torontoNow.dateStr, currentSlot);
    });

    return NextResponse.json({ showings }, { status: 200 });
  } catch (err) {
    if (err instanceof SupabaseConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    console.error("Unexpected GET /api/showings error:", err);
    return NextResponse.json(
      { error: "Unable to load saved showings right now." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid request body. Expected JSON." },
        { status: 400 }
      );
    }

    const parsed = createShowingInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? "Please check the showing details.",
        },
        { status: 400 }
      );
    }

    const input = parsed.data;
    const citySlug = normalizeCitySlug(input.citySlug);
    const city = getCityBySlug(citySlug);
    const slotDef = getTimeSlotDefinition(input.timeSlot);

    if (!city || !slotDef) {
      return NextResponse.json(
        { error: "Unsupported city or time slot." },
        { status: 400 }
      );
    }

    const now = new Date();
    const torontoNow = getTorontoNowParts(now);

    if (isSlotCompletelyOver(input.showingDate, slotDef.endHour, torontoNow)) {
      return NextResponse.json(
        {
          error:
            "That time slot has already passed in Toronto time. Please choose an upcoming window.",
        },
        { status: 400 }
      );
    }

    // Snapshot the forecast at booking time so we can flag future weather changes
    let matchedSlot: EvaluatedSlot | null = null;
    try {
      const { forecast } = await getCachedOrLiveForecast(city, { now });
      const schedule = buildPlannerSchedule(forecast, now);
      matchedSlot =
        schedule.allSlots.find(
          (s) => s.date === input.showingDate && s.slotId === input.timeSlot
        ) ?? null;
    } catch (err) {
      console.warn("Booking showing without live weather snapshot:", err);
    }

    const supabase = getSupabaseServerClient();
    const { data, error } = await supabase
      .from("saved_showings")
      .insert({
        city_slug: city.slug,
        property_address: input.propertyAddress,
        showing_date: input.showingDate,
        time_slot: input.timeSlot,
        agent_name: input.agentName,
        booked_rating: matchedSlot?.rating ?? "fair",
        booked_score: matchedSlot?.score ?? 50,
        booked_summary:
          matchedSlot?.reason ?? "Forecast unavailable at time of booking",
        booked_temp_c: matchedSlot ? matchedSlot.tempC : null,
        booked_precip_prob: matchedSlot ? matchedSlot.precipProb : null,
      })
      .select(
        "id, city_slug, property_address, showing_date, time_slot, agent_name, booked_rating, booked_score, booked_summary, booked_temp_c, booked_precip_prob, created_at"
      )
      .single();

    if (error || !data) {
      console.error("Supabase saved_showings insert error:", error?.message);
      return NextResponse.json(
        { error: "Could not save showing. Please try again." },
        { status: 500 }
      );
    }

    const record = mapRowToSavedShowing(
      data as DbShowingRow,
      torontoNow.dateStr,
      matchedSlot
    );

    return NextResponse.json({ showing: record }, { status: 201 });
  } catch (err) {
    if (err instanceof SupabaseConfigError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    console.error("Unexpected POST /api/showings error:", err);
    return NextResponse.json(
      { error: "Could not save showing. Please try again." },
      { status: 500 }
    );
  }
}
