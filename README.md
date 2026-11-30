# Showing Day Planner — GTA Real Estate Weather Advisor

A mobile-first Next.js + TypeScript web app for Greater Toronto Area (GTA) realtors to pick the best days and daytime windows for property showings and open houses, save planned showings for the team, and get alerted if a booked slot's forecast turns bad.

---

## Running Locally & Running Tests

### 1. Prerequisites
- Node.js 20+ and npm
- A free [Supabase](https://supabase.com) project

### 2. Environment Setup
Copy `.env.example` to `.env.local` and fill in your server-only Supabase credentials (from **Project Settings → API**):

```bash
cp .env.example .env.local
```

```env
SUPABASE_URL=https://your-project-id.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
WEATHER_CACHE_TTL_MINUTES=60
```

> **Security note:** Never prefix `SUPABASE_SERVICE_ROLE_KEY` with `NEXT_PUBLIC_`. All database reads and writes happen inside server-side Next.js Route Handlers (`/api/weather`, `/api/showings`), and Row-Level Security denies direct `anon`/`authenticated` browser access.

### 3. Database Migration
Run [`supabase/migrations/001_initial_schema.sql`](supabase/migrations/001_initial_schema.sql) in the Supabase SQL Editor (or via Supabase CLI). It creates:
- `public.weather_cache` — cached 7-day Open-Meteo forecasts per GTA city
- `public.saved_showings` — planned team showings with the weather snapshot captured at booking time
- Constraints, indexes, `updated_at` trigger, and restrictive RLS policies

### 4. Start the App & Run Tests
```bash
npm install
npm run dev        # http://localhost:3000
```

```bash
npm test           # Run Vitest unit tests (recommendations, Toronto time, cache, showings)
npm run typecheck  # TypeScript check (tsc --noEmit)
npm run build      # Production build check
```

---

## Showing Slot Rules (Good / Fair / Bad) & Reasoning

Realtors care about **buyer turnout**, **clean interiors (no muddy/wet floors)**, **signage/curb appeal**, and **natural light for photos and tours**. Every 2-hour daytime slot (**10 AM–12 PM**, **12–2 PM**, **2–4 PM**, **4–6 PM** in `America/Toronto`) starts at **100 points** and deducts points based on the worst conditions in that 2-hour window:

1. **Precipitation & Storm Risk (highest weight):**
   - Thunderstorms, freezing rain, heavy rain, or moderate/heavy snow (`-52` to `-65`) push any slot straight to **Bad**.
   - Light rain, drizzle, or flurries (`-32`) and high precipitation probability (`-5` to `-22`) penalize wet walkways and lower walk-in traffic.
2. **Wind & Gusts:**
   - Strong gusts (`≥ 50 km/h` or sustained `≥ 35 km/h`, `-28`) knock over open-house A-frame signs and rush exterior tours; moderate gusts (`≥ 35 km/h`, `-14`) make yards less pleasant.
3. **Toronto Seasonal Comfort & Slush/Ice:**
   - Ideal comfort is `10°C–24°C` (`0` penalty), crisp cool days `2°C–9°C` (`-5`), chilly `-5°C–1°C` (`-14`), and bitter cold `< -5°C` (`-26` to `-40`) using the harsher of air temperature and feels-like temperature.
   - Near-freezing temperatures (`≤ 2°C`) combined with precipitation trigger an extra `-14` ("slippery walkways" / tracked-in salt and slush).
4. **Natural Light & Visibility:**
   - Fog or visibility `< 2 km` (`-18`), heavy overcast (`-4`), or slots where sunset occurs within the first hour (`-12`, e.g., `4–6 PM` after a `4:42 PM` winter sunset) warn agents about low natural light. Clear dry daylight earns `+4` (capped at 100).

**Tiers:**
- **Good (75–100):** Recommended — dry, manageable wind, comfortable/workable temperatures.
- **Fair (50–74):** Workable with minor drawbacks (breezy, damp chance, or post-sunset dusk).
- **Bad (0–49):** Avoid if possible — active rain/snow/freezing rain, high gusts, or severe cold.

Past slots whose start hour has already passed in `America/Toronto` are excluded from the ranked recommendations so agents only see actionable upcoming windows.

---

## Caching & Open-Meteo Request Frequency

- **Shared Supabase Cache (`weather_cache`):** Each of the 6 supported GTA cities (**Toronto, Mississauga, Brampton, Vaughan, Oakville, Milton**) is cached by `city_slug` with a **60-minute TTL** (Open-Meteo forecast models update hourly, and showings are planned days ahead).
- **How often Open-Meteo is called:** At most **once per city per hour** across all team members (maximum ~6 calls/hour total, zero calls on repeat page loads or city switches within the TTL). A manual **Refresh** button enforces a **60-second cooldown** to prevent accidental API spam.
- **Graceful Failure Handling:**
  - If Open-Meteo times out (8s limit) or returns an error and a stale cache row exists in Supabase, `/api/weather` serves the stale cache with an amber warning banner.
  - If Open-Meteo fails with no cache (or `/api/weather` is blocked in browser DevTools), the forecast panel displays a clear non-technical retry card while **Saved Showings** continues to load and function independently.

---

## Saved Showings & Weather-Change Alerts

When an agent saves a showing (property address, city, date, 2-hour slot, agent name), the server snapshots that slot's current `rating`, `score`, `temp`, `precipProb`, and summary into `saved_showings`. On every load of `/api/showings`, upcoming showings are compared against the latest forecast for that `(city, date, time_slot)`:
- **Turned Bad (`turned_bad`):** Highlighted in red if booked as `Good` or `Fair` and the forecast is now `Bad`.
- **Worsened / Already Bad:** Highlighted with a clear plain-English explanation of what changed.

---

## Assumptions, Scope & What I'd Do Next

- **Assumptions:** Hard-coded exact coordinates for the 6 GTA cities instead of calling Open-Meteo's geocoding endpoint (avoids ambiguity like Milton, ON vs. Milton, MA and eliminates an extra network failure point). No login is included per the brief, so any team member can view, add, or remove shared upcoming showings.
- **Skipped / Next steps with more time:**
  - Brokerage authentication + per-team RLS policies.
  - Proactive push/email alerts when a saved showing's forecast degrades overnight.
  - One-tap "Reschedule to next Good slot" suggestions and `.ics` calendar export.
  - Support for custom GTA neighborhoods/postal codes via geocoding.

---

## Note on AI Tools Used

I used AI coding assistance to scaffold the Next.js TypeScript project, draft the initial Open-Meteo Zod schemas, and generate baseline CSS and Vitest test cases. Two specific issues caught and fixed during testing and review:
1. **Winter Sunset Edge Case in `4–6 PM` Slots:** The initial daylight check only averaged Open-Meteo's hourly `is_day` flags (`16:00` = `1`, `17:00` = `0`), treating `4–6 PM` in late November (`4:42 PM` sunset) as 50% daylight and missing a low-light warning. I updated `evaluateSlot` to compare the daily `sunset` timestamp against `slot.startHour + 1` so late-afternoon winter slots accurately reflect post-sunset darkness.
2. **Tie-Breaking Among 100-Score Slots:** Initial ranking sorted tied `100`-score slots chronologically, putting a cooler, partly cloudy `10 AM–12 PM` window above a warmer, sunnier `12–2 PM` window. I added `cloudCover` tie-breaking in `buildPlannerSchedule` and verified the behavior with unit tests.
