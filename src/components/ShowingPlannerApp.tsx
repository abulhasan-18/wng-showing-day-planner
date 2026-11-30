"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_CITY_SLUG, GTA_CITIES } from "@/lib/cities";
import { TIME_SLOTS } from "@/lib/recommendations";
import { getTorontoNowParts, type TorontoNowParts } from "@/lib/toronto-time";
import type {
  CityPlannerResponse,
  CitySlug,
  EvaluatedSlot,
  SavedShowingRecord,
  ShowingRating,
  TimeSlotId,
} from "@/lib/types";
import { WeatherIcon } from "./WeatherIcon";

type SlotFilter = "all" | "good" | "next48";

function formatRelativeAge(isoTimestamp: string): string {
  const diffMs = Date.now() - new Date(isoTimestamp).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 60_000) return "just now";
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

function addDaysToIsoDate(dateStr: string, daysToAdd: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + daysToAdd, 12, 0, 0));
  return dt.toISOString().slice(0, 10);
}

function ratingLabel(rating: ShowingRating): string {
  if (rating === "good") return "Good";
  if (rating === "fair") return "Fair";
  return "Bad";
}

export function ShowingPlannerApp() {
  const [clientToronto, setClientToronto] = useState<TorontoNowParts | null>(null);

  const [selectedCity, setSelectedCity] = useState<CitySlug>(DEFAULT_CITY_SLUG);
  const [planner, setPlanner] = useState<CityPlannerResponse | null>(null);
  const [weatherLoading, setWeatherLoading] = useState<boolean>(true);
  const [weatherRefreshing, setWeatherRefreshing] = useState<boolean>(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);

  const [slotFilter, setSlotFilter] = useState<SlotFilter>("all");
  const [selectedDayDate, setSelectedDayDate] = useState<string | null>(null);
  const [showAllSlots, setShowAllSlots] = useState<boolean>(false);

  const [showings, setShowings] = useState<SavedShowingRecord[]>([]);
  const [showingsLoading, setShowingsLoading] = useState<boolean>(true);
  const [showingsError, setShowingsError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Booking form state
  const [formCity, setFormCity] = useState<CitySlug>(DEFAULT_CITY_SLUG);
  const [formAddress, setFormAddress] = useState<string>("");
  const [formDate, setFormDate] = useState<string>("");
  const [formSlot, setFormSlot] = useState<TimeSlotId>("12_14");
  const [formAgent, setFormAgent] = useState<string>("");
  const [formSubmitting, setFormSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const addressInputRef = useRef<HTMLInputElement | null>(null);
  const bookingSectionRef = useRef<HTMLElement | null>(null);
  const outlookSectionRef = useRef<HTMLElement | null>(null);
  const slotsSectionRef = useRef<HTMLElement | null>(null);

  const loadWeather = useCallback(
    async (citySlug: CitySlug, opts?: { refresh?: boolean }) => {
      const isRefresh = Boolean(opts?.refresh);
      if (isRefresh) {
        setWeatherRefreshing(true);
      } else {
        setWeatherLoading(true);
      }
      setWeatherError(null);

      try {
        const query = isRefresh
          ? `/api/weather?city=${encodeURIComponent(citySlug)}&refresh=true`
          : `/api/weather?city=${encodeURIComponent(citySlug)}`;

        const response = await fetch(query, { cache: "no-store" });
        const body = await response.json().catch(() => null);

        if (!response.ok) {
          throw new Error(
            body?.error ??
              "Unable to load the weather forecast right now. Please try again."
          );
        }

        const data = body as CityPlannerResponse;
        setPlanner(data);
        setSelectedDayDate(null);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "We couldn't reach the weather service. Please check your connection and try again.";
        setWeatherError(message);
        if (!isRefresh) {
          setPlanner(null);
        }
      } finally {
        setWeatherLoading(false);
        setWeatherRefreshing(false);
      }
    },
    []
  );

  const loadShowings = useCallback(async () => {
    setShowingsLoading(true);
    setShowingsError(null);
    try {
      const response = await fetch("/api/showings", { cache: "no-store" });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          body?.error ?? "Unable to load saved showings right now."
        );
      }
      setShowings((body?.showings ?? []) as SavedShowingRecord[]);
    } catch (err) {
      setShowingsError(
        err instanceof Error
          ? err.message
          : "Unable to load saved showings right now."
      );
    } finally {
      setShowingsLoading(false);
    }
  }, []);

  useEffect(() => {
    const nowParts = getTorontoNowParts();
    setClientToronto(nowParts);
    setFormDate((prev) => prev || nowParts.dateStr);
  }, []);

  useEffect(() => {
    void loadWeather(selectedCity);
  }, [selectedCity, loadWeather]);

  useEffect(() => {
    void loadShowings();
  }, [loadShowings]);

  // Keep booking form defaults aligned with the selected city and best upcoming slot
  useEffect(() => {
    setFormCity(selectedCity);
    if (planner?.rankedSlots[0]) {
      setFormDate(planner.rankedSlots[0].date);
      setFormSlot(planner.rankedSlots[0].slotId);
    }
  }, [selectedCity, planner]);

  const handleCitySelect = (slug: CitySlug) => {
    if (slug === selectedCity && !weatherError) return;
    setSelectedCity(slug);
    setShowAllSlots(false);
  };

  const prefillBookingFromSlot = (slot: EvaluatedSlot) => {
    setFormCity(selectedCity);
    setFormDate(slot.date);
    setFormSlot(slot.slotId);
    setFormError(null);
    setFormSuccess(null);
    bookingSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(() => {
      addressInputRef.current?.focus();
    }, 280);
  };

  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (formAddress.trim().length < 3) {
      setFormError("Please enter the property street address.");
      return;
    }
    if (formAgent.trim().length < 2) {
      setFormError("Please enter the agent's name.");
      return;
    }

    setFormSubmitting(true);
    try {
      const response = await fetch("/api/showings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          citySlug: formCity,
          propertyAddress: formAddress.trim(),
          showingDate: formDate,
          timeSlot: formSlot,
          agentName: formAgent.trim(),
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.error ?? "Could not save showing.");
      }

      const created = body.showing as SavedShowingRecord;
      setShowings((prev) =>
        [...prev, created].sort(
          (a, b) =>
            a.showingDate.localeCompare(b.showingDate) ||
            a.timeSlot.localeCompare(b.timeSlot)
        )
      );
      setFormAddress("");
      setFormSuccess(
        `Saved ${created.propertyAddress} (${created.dayLabel}, ${created.timeSlotLabel}).`
      );
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Could not save showing."
      );
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleDeleteShowing = async (id: string) => {
    setDeletingId(id);
    try {
      const response = await fetch(`/api/showings/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error ?? "Could not remove showing.");
      }
      setShowings((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      setShowingsError(
        err instanceof Error ? err.message : "Could not remove showing."
      );
    } finally {
      setDeletingId(null);
    }
  };

  const todayDateStr = planner?.torontoNow.dateStr ?? clientToronto?.dateStr ?? "";
  const maxDateStr = todayDateStr ? addDaysToIsoDate(todayDateStr, 6) : "";
  const tomorrowDateStr = todayDateStr ? addDaysToIsoDate(todayDateStr, 1) : "";

  const filteredSlots = useMemo(() => {
    if (!planner) return [];
    let list = planner.rankedSlots;

    if (selectedDayDate) {
      list = list.filter((s) => s.date === selectedDayDate);
    } else if (slotFilter === "good") {
      list = list.filter((s) => s.rating === "good");
    } else if (slotFilter === "next48") {
      list = list.filter(
        (s) => s.date === todayDateStr || s.date === tomorrowDateStr
      );
    }

    return list;
  }, [planner, selectedDayDate, slotFilter, todayDateStr, tomorrowDateStr]);

  const visibleSlots = showAllSlots ? filteredSlots : filteredSlots.slice(0, 6);
  const topSlot = planner?.rankedSlots[0] ?? null;

  const flaggedShowingsCount = useMemo(
    () =>
      showings.filter(
        (s) =>
          s.forecastTrend === "turned_bad" ||
          s.forecastTrend === "already_bad" ||
          s.forecastTrend === "worsened"
      ).length,
    [showings]
  );

  const turnedBadCount = useMemo(
    () => showings.filter((s) => s.forecastTrend === "turned_bad").length,
    [showings]
  );

  const previewFormSlot = useMemo(() => {
    if (!planner || formCity !== selectedCity) return null;
    return (
      planner.allSlots.find(
        (s) => s.date === formDate && s.slotId === formSlot
      ) ?? null
    );
  }, [planner, formCity, selectedCity, formDate, formSlot]);

  return (
    <div className="app-shell">
      <header className="top-header">
        <div className="header-inner">
          <div className="brand-block">
            <span className="brand-eyebrow">GTA Real Estate · Showing Advisor</span>
            <h1>Showing Day Planner</h1>
          </div>

          <div className="header-meta">
            <span className="time-pill" title="Current local time in Toronto">
              {planner?.torontoNow.timeLabel
                ? `Toronto · ${planner.torontoNow.timeLabel} ET`
                : clientToronto?.timeLabel
                ? `Toronto · ${clientToronto.timeLabel} ET`
                : "Toronto · ET"}
            </span>
            {planner && (
              <button
                type="button"
                className="refresh-pill"
                onClick={() => void loadWeather(selectedCity, { refresh: true })}
                disabled={weatherRefreshing}
                aria-label="Refresh forecast"
              >
                <span className={`dot ${planner.cache.isStale ? "dot-amber" : "dot-green"}`} />
                {weatherRefreshing
                  ? "Refreshing..."
                  : `${planner.cache.source === "cache" ? "Cached" : planner.cache.source === "stale_cache" ? "Offline cache" : "Live"} · ${formatRelativeAge(planner.cache.fetchedAt)}`}
              </button>
            )}
          </div>
        </div>

        <nav className="city-strip" aria-label="Select GTA city">
          {GTA_CITIES.map((city) => {
            const active = city.slug === selectedCity;
            return (
              <button
                key={city.slug}
                type="button"
                className={`city-chip ${active ? "city-chip-active" : ""}`}
                onClick={() => handleCitySelect(city.slug)}
                aria-pressed={active}
              >
                {city.name}
              </button>
            );
          })}
        </nav>

        <div className="mobile-jump-bar" aria-label="Jump to section">
          <button
            type="button"
            className="jump-btn"
            onClick={() =>
              slotsSectionRef.current?.scrollIntoView({ behavior: "smooth" })
            }
          >
            Best Times
          </button>
          <button
            type="button"
            className="jump-btn"
            onClick={() =>
              outlookSectionRef.current?.scrollIntoView({ behavior: "smooth" })
            }
          >
            7-Day Week
          </button>
          <button
            type="button"
            className={`jump-btn ${turnedBadCount > 0 ? "jump-btn-alert" : ""}`}
            onClick={() =>
              bookingSectionRef.current?.scrollIntoView({ behavior: "smooth" })
            }
          >
            Saved ({showings.length})
            {turnedBadCount > 0 && <span className="alert-dot" aria-hidden="true" />}
          </button>
        </div>
      </header>

      <main className="main-grid">
        {/* LEFT COLUMN: Forecast, Top Pick, Ranked Windows, 7-Day Outlook */}
        <div className="planner-column">
          {planner?.cache.isStale && planner.cache.warning && (
            <div className="notice-banner notice-warning" role="status">
              <div>
                <strong>Using saved forecast</strong> — {planner.cache.warning}
              </div>
              <button
                type="button"
                className="btn-inline"
                onClick={() => void loadWeather(selectedCity, { refresh: true })}
              >
                Retry live
              </button>
            </div>
          )}

          {weatherLoading ? (
            <section className="card skeleton-card" aria-busy="true" aria-label="Loading forecast">
              <div className="skeleton skeleton-eyebrow" />
              <div className="skeleton skeleton-title" />
              <div className="skeleton skeleton-text" />
              <div className="skeleton-grid">
                <div className="skeleton skeleton-box" />
                <div className="skeleton skeleton-box" />
                <div className="skeleton skeleton-box" />
              </div>
            </section>
          ) : weatherError ? (
            <section className="card error-card" role="alert">
              <div className="error-icon" aria-hidden="true">!</div>
              <h2>Live weather forecast is unavailable</h2>
              <p>
                {weatherError} Your saved showings on the team board are still
                safe and accessible.
              </p>
              <button
                type="button"
                className="btn-primary"
                onClick={() => void loadWeather(selectedCity)}
              >
                Try again
              </button>
            </section>
          ) : planner ? (
            <>
              {/* TOP PICK HERO */}
              {topSlot ? (
                <section className="card hero-card" aria-label="Best recommended showing slot">
                  <div className="hero-top">
                    <div>
                      <span className="hero-eyebrow">
                        Top Pick for {planner.city.name}
                      </span>
                      <h2 className="hero-slot-title">
                        {topSlot.dayLabel} · {topSlot.slotLabel}
                      </h2>
                    </div>
                    <span className={`rating-badge rating-${topSlot.rating}`}>
                      {ratingLabel(topSlot.rating)} · {topSlot.score}/100
                    </span>
                  </div>

                  <p className="hero-reason">{topSlot.reason}</p>

                  <div className="hero-footer">
                    <div className="metric-pills">
                      <span className="metric-pill">
                        <WeatherIcon kind={topSlot.weatherIcon} size={16} />
                        {Math.round(topSlot.tempC)}°C
                      </span>
                      <span className="metric-pill">
                        Precip {topSlot.precipProb}%
                      </span>
                      <span className="metric-pill">
                        Wind {topSlot.windKmh} km/h
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => prefillBookingFromSlot(topSlot)}
                    >
                      Book this slot
                    </button>
                  </div>
                </section>
              ) : (
                <section className="card empty-card">
                  <h2>No upcoming daytime slots available</h2>
                  <p>
                    Check back shortly or try refreshing the forecast for{" "}
                    {planner.city.name}.
                  </p>
                </section>
              )}

              {/* RANKED SHOWING WINDOWS */}
              <section
                ref={slotsSectionRef}
                className="card section-card"
                aria-label="Ranked daytime showing windows"
              >
                <div className="section-header">
                  <div>
                    <h2>Best Showing Windows</h2>
                    <p className="section-subtitle">
                      Daytime 2-hour slots (10 AM–6 PM ET) ranked best to worst
                    </p>
                  </div>

                  <div className="filter-pills" role="group" aria-label="Filter showing windows">
                    <button
                      type="button"
                      className={`filter-pill ${slotFilter === "all" && !selectedDayDate ? "filter-pill-active" : ""}`}
                      onClick={() => {
                        setSelectedDayDate(null);
                        setSlotFilter("all");
                      }}
                    >
                      Best first
                    </button>
                    <button
                      type="button"
                      className={`filter-pill ${slotFilter === "good" && !selectedDayDate ? "filter-pill-active" : ""}`}
                      onClick={() => {
                        setSelectedDayDate(null);
                        setSlotFilter("good");
                      }}
                    >
                      Good only
                    </button>
                    <button
                      type="button"
                      className={`filter-pill ${slotFilter === "next48" && !selectedDayDate ? "filter-pill-active" : ""}`}
                      onClick={() => {
                        setSelectedDayDate(null);
                        setSlotFilter("next48");
                      }}
                    >
                      Today &amp; Tomorrow
                    </button>
                  </div>
                </div>

                {selectedDayDate && (
                  <div className="day-filter-banner">
                    <span>
                      Showing windows for{" "}
                      <strong>
                        {planner.days.find((d) => d.date === selectedDayDate)?.dayLabel ??
                          selectedDayDate}
                      </strong>
                    </span>
                    <button
                      type="button"
                      className="btn-link"
                      onClick={() => setSelectedDayDate(null)}
                    >
                      Show all days
                    </button>
                  </div>
                )}

                {visibleSlots.length === 0 ? (
                  <div className="empty-inline">
                    <p>
                      No slots match this filter right now.{" "}
                      <button
                        type="button"
                        className="btn-link"
                        onClick={() => {
                          setSelectedDayDate(null);
                          setSlotFilter("all");
                        }}
                      >
                        View all ranked slots
                      </button>
                    </p>
                  </div>
                ) : (
                  <div className="slots-list">
                    {visibleSlots.map((slot, index) => (
                      <article
                        key={slot.id}
                        className={`slot-row slot-row-${slot.rating}`}
                      >
                        <div className="slot-rank" aria-label={`Rank ${index + 1}`}>
                          #{index + 1}
                        </div>

                        <div className="slot-main">
                          <div className="slot-head">
                            <div>
                              <span className="slot-day">{slot.dayLabel}</span>
                              <span className="slot-time">{slot.slotLabel}</span>
                            </div>
                            <span className={`rating-badge rating-${slot.rating}`}>
                              {ratingLabel(slot.rating)} · {slot.score}
                            </span>
                          </div>

                          <p className="slot-reason">{slot.reason}</p>

                          <div className="slot-meta-row">
                            <span className="mini-stat">
                              <WeatherIcon kind={slot.weatherIcon} size={14} />
                              {Math.round(slot.tempC)}°C
                            </span>
                            <span className="mini-stat">
                              Precip {slot.precipProb}%
                            </span>
                            <span className="mini-stat">
                              Wind {slot.windKmh} km/h
                            </span>
                            <button
                              type="button"
                              className="btn-book-slot"
                              onClick={() => prefillBookingFromSlot(slot)}
                            >
                              Book
                            </button>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                )}

                {filteredSlots.length > 6 && (
                  <button
                    type="button"
                    className="btn-secondary full-width"
                    onClick={() => setShowAllSlots((prev) => !prev)}
                  >
                    {showAllSlots
                      ? "Show fewer slots"
                      : `Show all ${filteredSlots.length} ranked slots`}
                  </button>
                )}
              </section>

              {/* 7-DAY WEEK-AHEAD OUTLOOK */}
              <section
                ref={outlookSectionRef}
                className="card section-card"
                aria-label="7-day weather outlook"
              >
                <div className="section-header">
                  <div>
                    <h2>7-Day Outlook · {planner.city.name}</h2>
                    <p className="section-subtitle">
                      Tap a day to inspect its showing windows above
                    </p>
                  </div>
                </div>

                <div className="week-grid">
                  {planner.days.map((day) => {
                    const isSelected = selectedDayDate === day.date;
                    return (
                      <button
                        key={day.date}
                        type="button"
                        className={`day-card ${isSelected ? "day-card-selected" : ""}`}
                        onClick={() => {
                          setSelectedDayDate(isSelected ? null : day.date);
                          if (!isSelected) {
                            slotsSectionRef.current?.scrollIntoView({
                              behavior: "smooth",
                              block: "start",
                            });
                          }
                        }}
                      >
                        <div className="day-card-top">
                          <span className="day-card-title">{day.shortDayLabel}</span>
                          <WeatherIcon kind={day.weatherIcon} size={22} />
                        </div>

                        <div className="day-temps">
                          <span className="temp-hi">{Math.round(day.tempMaxC)}°</span>
                          <span className="temp-lo">{Math.round(day.tempMinC)}°</span>
                        </div>

                        <div className="day-condition">{day.weatherLabel}</div>

                        <div className="day-stats">
                          <span>Precip {day.precipProbMax}%</span>
                          <span>Wind {day.windMaxKmh} km/h</span>
                          <span>Sunset {day.sunsetLabel}</span>
                        </div>

                        {day.bestSlot && (
                          <div className={`day-best rating-soft-${day.bestSlot.rating}`}>
                            Best: {day.bestSlot.slotLabel}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
            </>
          ) : null}
        </div>

        {/* RIGHT COLUMN: Save Showing Form + Saved Team Showings */}
        <aside className="showings-column" ref={bookingSectionRef}>
          <section className="card section-card" aria-label="Save a planned showing">
            <div className="section-header-compact">
              <h2>Save a Showing</h2>
              <p className="section-subtitle">
                Share with the team &amp; monitor forecast changes
              </p>
            </div>

            <form className="booking-form" onSubmit={handleBookingSubmit} noValidate>
              <div className="form-field">
                <label htmlFor="showing-address">Property address</label>
                <input
                  ref={addressInputRef}
                  id="showing-address"
                  type="text"
                  placeholder="e.g. 245 Queen St W, Unit 402"
                  value={formAddress}
                  onChange={(e) => setFormAddress(e.target.value)}
                  maxLength={200}
                  required
                />
              </div>

              <div className="form-row-2">
                <div className="form-field">
                  <label htmlFor="showing-city">City</label>
                  <select
                    id="showing-city"
                    value={formCity}
                    onChange={(e) => setFormCity(e.target.value as CitySlug)}
                  >
                    {GTA_CITIES.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="showing-agent">Agent name</label>
                  <input
                    id="showing-agent"
                    type="text"
                    placeholder="e.g. Maya Patel"
                    value={formAgent}
                    onChange={(e) => setFormAgent(e.target.value)}
                    maxLength={100}
                    required
                  />
                </div>
              </div>

              <div className="form-row-2">
                <div className="form-field">
                  <label htmlFor="showing-date">Date (Toronto)</label>
                  <input
                    id="showing-date"
                    type="date"
                    value={formDate}
                    min={todayDateStr || undefined}
                    max={maxDateStr || undefined}
                    onChange={(e) => setFormDate(e.target.value)}
                    required
                  />
                </div>

                <div className="form-field">
                  <label htmlFor="showing-slot">Time slot (ET)</label>
                  <select
                    id="showing-slot"
                    value={formSlot}
                    onChange={(e) => setFormSlot(e.target.value as TimeSlotId)}
                  >
                    {TIME_SLOTS.map((slot) => (
                      <option key={slot.id} value={slot.id}>
                        {slot.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {previewFormSlot && (
                <div className={`slot-preview rating-soft-${previewFormSlot.rating}`}>
                  <span className="slot-preview-badge">
                    {ratingLabel(previewFormSlot.rating)} ({previewFormSlot.score}/100)
                  </span>
                  <span>{previewFormSlot.reason}</span>
                </div>
              )}

              {formError && (
                <div className="form-feedback form-feedback-error" role="alert">
                  {formError}
                </div>
              )}
              {formSuccess && (
                <div className="form-feedback form-feedback-success" role="status">
                  {formSuccess}
                </div>
              )}

              <button
                type="submit"
                className="btn-primary full-width"
                disabled={formSubmitting}
              >
                {formSubmitting ? "Saving showing..." : "Save planned showing"}
              </button>
            </form>
          </section>

          <section className="card section-card" aria-label="Upcoming saved showings">
            <div className="section-header-compact showings-list-head">
              <div>
                <h2>Upcoming Showings ({showings.length})</h2>
                <p className="section-subtitle">
                  Checked against the latest forecast
                </p>
              </div>
              {flaggedShowingsCount > 0 && (
                <span className="alert-count-pill">
                  {flaggedShowingsCount} weather alert
                  {flaggedShowingsCount > 1 ? "s" : ""}
                </span>
              )}
            </div>

            {showingsLoading ? (
              <div className="skeleton-list" aria-busy="true">
                <div className="skeleton skeleton-box" />
                <div className="skeleton skeleton-box" />
              </div>
            ) : showingsError ? (
              <div className="empty-inline">
                <p>{showingsError}</p>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => void loadShowings()}
                >
                  Retry loading showings
                </button>
              </div>
            ) : showings.length === 0 ? (
              <div className="empty-inline">
                <p>
                  No upcoming showings saved yet. Tap <strong>Book</strong> on any
                  recommended time slot or add one above so the team can track it.
                </p>
              </div>
            ) : (
              <div className="saved-list">
                {showings.map((item) => {
                  const isTurnedBad = item.forecastTrend === "turned_bad";
                  const isBad =
                    isTurnedBad || item.forecastTrend === "already_bad";
                  const isWorsened = item.forecastTrend === "worsened";

                  return (
                    <article
                      key={item.id}
                      className={`saved-card ${
                        isBad
                          ? "saved-card-danger"
                          : isWorsened
                          ? "saved-card-warning"
                          : ""
                      }`}
                    >
                      {item.flagMessage && (
                        <div
                          className={`saved-alert ${
                            isBad ? "saved-alert-danger" : "saved-alert-warning"
                          }`}
                          role="status"
                        >
                          <strong>
                            {isTurnedBad
                              ? "Forecast turned bad"
                              : isBad
                              ? "Bad weather alert"
                              : "Forecast worsened"}
                          </strong>
                          <span>{item.flagMessage}</span>
                        </div>
                      )}

                      <div className="saved-card-top">
                        <div>
                          <h3>{item.propertyAddress}</h3>
                          <p className="saved-when">
                            {item.cityName} · {item.dayLabel} ·{" "}
                            {item.timeSlotLabel}
                          </p>
                        </div>

                        {item.currentForecast ? (
                          <span
                            className={`rating-badge rating-${item.currentForecast.rating}`}
                          >
                            {ratingLabel(item.currentForecast.rating)}
                          </span>
                        ) : (
                          <span className="rating-badge rating-neutral">
                            No live check
                          </span>
                        )}
                      </div>

                      <div className="saved-forecast-box">
                        {item.currentForecast ? (
                          <p className="saved-forecast-line">
                            <WeatherIcon
                              kind={item.currentForecast.weatherIcon}
                              size={15}
                            />
                            <span>
                              <strong>Now:</strong> {item.currentForecast.reason}
                            </span>
                          </p>
                        ) : (
                          <p className="saved-forecast-line">
                            <span>
                              Live forecast unavailable — originally booked as{" "}
                              <strong>{ratingLabel(item.bookedRating)}</strong> (
                              {item.bookedSummary})
                            </span>
                          </p>
                        )}

                        {item.forecastTrend === "on_track" && (
                          <span className="trend-chip trend-good">
                            On track (booked {ratingLabel(item.bookedRating)})
                          </span>
                        )}
                        {item.forecastTrend === "improved" && (
                          <span className="trend-chip trend-good">
                            Improved since booking (was{" "}
                            {ratingLabel(item.bookedRating)})
                          </span>
                        )}
                      </div>

                      <div className="saved-card-footer">
                        <span className="agent-tag">Agent: {item.agentName}</span>
                        <button
                          type="button"
                          className="btn-remove"
                          onClick={() => void handleDeleteShowing(item.id)}
                          disabled={deletingId === item.id}
                        >
                          {deletingId === item.id ? "Removing..." : "Remove"}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </aside>
      </main>
    </div>
  );
}
