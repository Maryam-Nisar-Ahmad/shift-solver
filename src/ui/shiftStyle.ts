// Each shift type (by name) gets a color slot in a fixed order and a short code.
// The code is written in every cell, so color is never the only signal.
// More than six types: the rest are gray (slot 0), never a repeated color.

import { isNightShift } from "../model/time";
import type { Problem } from "../model/types";

export interface ShiftStyle {
  name: string;
  code: string;
  slot: number;
  night: boolean;
  times: string;
}

export function shiftStyles(problem: Problem): Map<string, ShiftStyle> {
  const byName = new Map<string, ShiftStyle>();
  const used = new Set<string>();
  for (const shift of problem.shifts) {
    if (byName.has(shift.name)) continue;
    const words = shift.name.trim().split(/\s+/).filter(Boolean);
    let code = words.map((w) => w[0]?.toUpperCase() ?? "").join("").slice(0, 3) || "S";
    if (words.length === 1) code = words[0].slice(0, 2).toUpperCase();
    let unique = code;
    for (let i = 2; used.has(unique); i++) unique = `${code}${i}`;
    used.add(unique);
    const slot = byName.size < 6 ? byName.size + 1 : 0;
    byName.set(shift.name, {
      name: shift.name,
      code: unique,
      slot,
      night: isNightShift(shift),
      times: `${shift.start} to ${shift.end}`,
    });
  }
  return byName;
}

export function chipStyle(style: ShiftStyle): string {
  return `--chip-c: var(--c${style.slot}); --chip-t: var(--t${style.slot})`;
}
