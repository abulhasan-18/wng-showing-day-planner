import { describe, expect, it } from "vitest";
import {
  formatDayLabel,
  formatLocalIsoClock,
  getTorontoNowParts,
  isSlotCompletelyOver,
  isSlotStartPassed,
} from "@/lib/toronto-time";

describe("toronto-time helpers", () => {
  it("converts UTC timestamp after Toronto midnight rollover correctly", () => {
    // 2026-12-01T02:30:00Z is 2026-11-30 9:30 PM EST in Toronto (UTC-5)
    const parts = getTorontoNowParts(new Date("2026-12-01T02:30:00Z"));
    expect(parts.dateStr).toBe("2026-11-30");
    expect(parts.hour).toBe(21);
    expect(parts.minute).toBe(30);
    expect(parts.timeLabel).toContain("9:30");
    expect(parts.timeLabel).toContain("PM");
  });

  it("formats Today, Tomorrow, and future dates cleanly", () => {
    expect(formatDayLabel("2026-11-30", "2026-11-30")).toMatch(/^Today · /);
    expect(formatDayLabel("2026-12-01", "2026-11-30")).toMatch(/^Tomorrow · /);
    expect(formatDayLabel("2026-12-02", "2026-11-30")).toBe("Wed, Dec 2");
  });

  it("formats Open-Meteo local ISO timestamps to 12-hour clock", () => {
    expect(formatLocalIsoClock("2026-11-30T16:42")).toBe("4:42 PM");
    expect(formatLocalIsoClock("2026-11-30T07:30")).toBe("7:30 AM");
    expect(formatLocalIsoClock("2026-11-30T12:00")).toBe("12:00 PM");
  });

  it("determines whether a showing slot has started or ended in Toronto time", () => {
    const torontoNow = {
      dateStr: "2026-11-30",
      hour: 13, // 1 PM Toronto
      minute: 15,
      timeLabel: "1:15 PM",
    };

    // 12-2 PM has started (hour 13 >= 12), but has not ended (hour 13 < 14)
    expect(isSlotStartPassed("2026-11-30", 12, torontoNow)).toBe(true);
    expect(isSlotCompletelyOver("2026-11-30", 14, torontoNow)).toBe(false);

    // 10-12 PM is completely over
    expect(isSlotCompletelyOver("2026-11-30", 12, torontoNow)).toBe(true);

    // 2-4 PM has not started
    expect(isSlotStartPassed("2026-11-30", 14, torontoNow)).toBe(false);

    // Tomorrow's slots are neither started nor over
    expect(isSlotStartPassed("2026-12-01", 10, torontoNow)).toBe(false);
  });
});
