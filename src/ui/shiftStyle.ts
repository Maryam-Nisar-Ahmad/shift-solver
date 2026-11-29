// Each shift gets a kind by its time of day: early (sun), late (sunset) or
// night (moon). The kind gives the color and the icon. Each shift name also
// gets a short text code that is written in every cell, so color is never
// the only signal.

import { isNightShift, parseTime } from "../model/time";
import type { Problem, Shift } from "../model/types";

export type ShiftKind = "early" | "late" | "night";

export const KIND_TEXT: Record<ShiftKind, string> = {
  early: "Early",
  late: "Late",
  night: "Night",
};

export const KIND_ICON: Record<ShiftKind, string> = {
  early: "sun",
  late: "sunset",
  night: "moon",
};

/** Night if it is a night shift by law or starts at 20:00 or later; early if it starts before 12:00. */
export function shiftKind(shift: Shift): ShiftKind {
  let start = 0;
  try {
    start = parseTime(shift.start);
  } catch {
    return "early";
  }
  let night = false;
  try {
    night = isNightShift(shift);
  } catch {
    night = false;
  }
  if (night || start >= 20 * 60) return "night";
  if (start < 12 * 60) return "early";
  return "late";
}

export interface ShiftStyle {
  name: string;
  code: string;
  kind: ShiftKind;
  times: string;
}

/** A short code for a shift name: "Early lead" is "EL", "Night" stays "Night". */
function baseCode(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "S";
  if (words.length === 1) {
    const w = words[0];
    return w.length <= 5 ? w : w.slice(0, 3);
  }
  return words.map((w) => w[0].toUpperCase()).join("").slice(0, 3);
}

export function shiftStyles(problem: Problem): Map<string, ShiftStyle> {
  const byName = new Map<string, ShiftStyle>();
  const used = new Set<string>();
  for (const shift of problem.shifts) {
    if (byName.has(shift.name)) continue;
    const code = baseCode(shift.name);
    let unique = code;
    for (let i = 2; used.has(unique.toLowerCase()); i++) unique = `${code}${i}`;
    used.add(unique.toLowerCase());
    byName.set(shift.name, {
      name: shift.name,
      code: unique,
      kind: shiftKind(shift),
      times: `${shift.start} to ${shift.end}`,
    });
  }
  return byName;
}

// Colored initial avatars. Color comes from the name, so it stays the same.
const AVATARS = ["c-indigo", "c-teal", "c-coral", "c-amber", "c-green", "c-night"];

export function avatarClass(name: string): string {
  let n = 0;
  for (const ch of name) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATARS[n % AVATARS.length];
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}
