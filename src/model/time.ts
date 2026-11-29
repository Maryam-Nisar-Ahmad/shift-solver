// Time helpers. Every shift is turned into two numbers: the minute it starts
// and the minute it ends, counted from Monday 00:00 of the planning week.
// This makes shifts that cross midnight easy: the end is simply later.

import type { Shift } from "./types";

export const MINUTES_PER_DAY = 24 * 60;

/** Turns "HH:MM" into minutes after midnight. Throws on bad input. */
export function parseTime(text: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!match) throw new Error(`"${text}" is not a time like 08:30`);
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 24 || minutes > 59 || (hours === 24 && minutes > 0)) {
    throw new Error(`"${text}" is not a real time of day`);
  }
  return hours * 60 + minutes;
}

/** True if the text is a valid "HH:MM" time. */
export function isTime(text: string): boolean {
  try {
    parseTime(text);
    return true;
  } catch {
    return false;
  }
}

/** Start and end of a shift in minutes from Monday 00:00. */
export function shiftSpan(shift: Shift): { start: number; end: number } {
  const start = shift.day * MINUTES_PER_DAY + parseTime(shift.start);
  let end = shift.day * MINUTES_PER_DAY + parseTime(shift.end);
  // An end time at or before the start time means the shift ends next day.
  if (end <= start) end += MINUTES_PER_DAY;
  return { start, end };
}

/** Length of a shift in hours. */
export function shiftHours(shift: Shift): number {
  const { start, end } = shiftSpan(shift);
  return (end - start) / 60;
}

/**
 * Rest time in hours between two shifts: from the end of the one that starts
 * first to the start of the other. A negative number means they overlap.
 */
export function restGapHours(a: Shift, b: Shift): number {
  const spanA = shiftSpan(a);
  const spanB = shiftSpan(b);
  const [first, second] = spanA.start <= spanB.start ? [spanA, spanB] : [spanB, spanA];
  return (second.start - first.end) / 60;
}

/** True if the two shifts share some time. */
export function overlaps(a: Shift, b: Shift): boolean {
  return restGapHours(a, b) < 0;
}

// German working time law (Arbeitszeitgesetz, section 2) calls work between
// 23:00 and 06:00 "night time", and a shift is a night shift if more than
// two hours of it fall in that window.
const NIGHT_START = 23 * 60;
const NIGHT_END = 6 * 60;

/** Minutes of a shift that fall between 23:00 and 06:00. */
export function nightMinutes(shift: Shift): number {
  const { start, end } = shiftSpan(shift);
  let total = 0;
  // Look at every night window that could touch the shift.
  const firstDay = Math.floor(start / MINUTES_PER_DAY) - 1;
  const lastDay = Math.floor(end / MINUTES_PER_DAY);
  for (let d = firstDay; d <= lastDay; d++) {
    const windowStart = d * MINUTES_PER_DAY + NIGHT_START;
    const windowEnd = (d + 1) * MINUTES_PER_DAY + NIGHT_END;
    total += Math.max(0, Math.min(end, windowEnd) - Math.max(start, windowStart));
  }
  return total;
}

export function isNightShift(shift: Shift): boolean {
  return nightMinutes(shift) > 120;
}

/** Saturday (5) and Sunday (6) count as weekend days. */
export function isWeekendShift(shift: Shift): boolean {
  return shift.day === 5 || shift.day === 6;
}
