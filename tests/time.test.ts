import { describe, expect, it } from "vitest";
import {
  isNightShift,
  isTime,
  isWeekendShift,
  nightMinutes,
  overlaps,
  parseTime,
  restGapHours,
  shiftHours,
  shiftSpan,
} from "../src/model/time";
import type { Shift } from "../src/model/types";

function shift(day: number, start: string, end: string): Shift {
  return { id: `s${day}${start}`, name: "test", day, start, end, required: 1 };
}

describe("parseTime", () => {
  it("reads normal times", () => {
    expect(parseTime("00:00")).toBe(0);
    expect(parseTime("08:30")).toBe(510);
    expect(parseTime("7:05")).toBe(425);
    expect(parseTime("24:00")).toBe(1440);
  });
  it("rejects bad times", () => {
    expect(() => parseTime("25:00")).toThrow();
    expect(() => parseTime("12:60")).toThrow();
    expect(() => parseTime("noon")).toThrow();
    expect(isTime("24:30")).toBe(false);
    expect(isTime("09:15")).toBe(true);
  });
});

describe("shift length", () => {
  it("counts a day shift", () => {
    expect(shiftHours(shift(0, "08:00", "16:00"))).toBe(8);
  });
  it("counts a shift that crosses midnight", () => {
    const night = shift(1, "22:00", "06:00");
    expect(shiftHours(night)).toBe(8);
    expect(shiftSpan(night)).toEqual({ start: 1440 + 1320, end: 2 * 1440 + 360 });
  });
  it("treats equal start and end as a full day", () => {
    expect(shiftHours(shift(0, "07:00", "07:00"))).toBe(24);
  });
});

describe("rest gap", () => {
  it("measures rest between shifts on following days", () => {
    // Monday 14:00 to 22:00, then Tuesday 06:00: only 8 hours of rest.
    expect(restGapHours(shift(0, "14:00", "22:00"), shift(1, "06:00", "14:00"))).toBe(8);
  });
  it("is the same in both orders", () => {
    const a = shift(0, "14:00", "22:00");
    const b = shift(1, "06:00", "14:00");
    expect(restGapHours(b, a)).toBe(restGapHours(a, b));
  });
  it("measures rest after a night shift that crosses midnight", () => {
    // Monday 22:00 to Tuesday 06:00, then Tuesday 14:00: 8 hours of rest.
    expect(restGapHours(shift(0, "22:00", "06:00"), shift(1, "14:00", "22:00"))).toBe(8);
    // Then Tuesday 22:00 again: 16 hours of rest.
    expect(restGapHours(shift(0, "22:00", "06:00"), shift(1, "22:00", "06:00"))).toBe(16);
  });
  it("finds overlaps, including across midnight", () => {
    expect(overlaps(shift(0, "22:00", "06:00"), shift(1, "05:00", "13:00"))).toBe(true);
    expect(overlaps(shift(0, "08:00", "12:00"), shift(0, "12:00", "16:00"))).toBe(false);
    expect(restGapHours(shift(0, "08:00", "12:00"), shift(0, "12:00", "16:00"))).toBe(0);
  });
  it("measures rest from Sunday into a long gap", () => {
    expect(restGapHours(shift(0, "06:00", "14:00"), shift(6, "06:00", "14:00"))).toBe(136);
  });
});

describe("night and weekend", () => {
  it("knows night shifts", () => {
    expect(nightMinutes(shift(0, "22:00", "06:00"))).toBe(7 * 60);
    expect(isNightShift(shift(0, "22:00", "06:00"))).toBe(true);
    expect(isNightShift(shift(0, "14:00", "22:00"))).toBe(false);
    // 04:00 to 12:00 has 2 hours of night time, which is not more than 2.
    expect(isNightShift(shift(2, "04:00", "12:00"))).toBe(false);
    expect(isNightShift(shift(2, "03:00", "11:00"))).toBe(true);
  });
  it("knows weekend shifts", () => {
    expect(isWeekendShift(shift(4, "08:00", "16:00"))).toBe(false);
    expect(isWeekendShift(shift(5, "08:00", "16:00"))).toBe(true);
    expect(isWeekendShift(shift(6, "08:00", "16:00"))).toBe(true);
  });
});
