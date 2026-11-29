// "Relax this rule" suggestions for plans with empty places.
//
// Ideas come from the explanation (which rule blocked which person). Every
// idea is then checked by solving again (stage 1, proven): only ideas that
// really lower the number of empty places are kept, with the new number.

import type { ShortageExplanation } from "./explain";
import { minimumEmptyPlaces, type HighsLike } from "./solve";
import { shiftHours } from "./time";
import { DAY_NAMES, type Problem } from "./types";

export type Change =
  | { kind: "minRest"; value: number }
  | { kind: "maxDaysInRow"; value: number }
  | { kind: "minDaysOff"; value: number }
  | { kind: "oneShiftPerDay"; value: false }
  | { kind: "maxHoursPerDay"; value: number }
  | { kind: "weeklyHours"; personId: string; value: number }
  | { kind: "available"; personId: string; day: number };

export interface Suggestion {
  change: Change;
  label: string;
  emptyBefore: number;
  emptyAfter: number;
}

/** Most ideas that are checked by solving. Each check is one stage 1 solve. */
export const MAX_CHECKS = 8;

export function applyChange(problem: Problem, change: Change): Problem {
  const rules = { ...problem.rules };
  let people = problem.people;
  switch (change.kind) {
    case "minRest":
      rules.minRestHours = change.value;
      break;
    case "maxDaysInRow":
      rules.maxDaysInRow = change.value;
      break;
    case "minDaysOff":
      rules.minDaysOff = change.value;
      break;
    case "oneShiftPerDay":
      rules.oneShiftPerDay = false;
      break;
    case "maxHoursPerDay":
      rules.maxHoursPerDay = change.value;
      break;
    case "weeklyHours":
      people = people.map((p) => (p.id === change.personId ? { ...p, maxHoursPerWeek: change.value } : p));
      break;
    case "available":
      people = people.map((p) =>
        p.id === change.personId ? { ...p, unavailableDays: p.unavailableDays.filter((d) => d !== change.day) } : p,
      );
      break;
  }
  return { ...problem, rules, people };
}

export function describeChange(problem: Problem, change: Change): string {
  const name = (id: string) => problem.people.find((p) => p.id === id)?.name ?? id;
  const r = problem.rules;
  switch (change.kind) {
    case "minRest":
      return `Lower the minimum rest from ${r.minRestHours} to ${change.value} hours`;
    case "maxDaysInRow":
      return `Allow ${change.value} days in a row instead of ${r.maxDaysInRow}`;
    case "minDaysOff":
      return `Give at least ${change.value} days off instead of ${r.minDaysOff}`;
    case "oneShiftPerDay":
      return "Allow two shifts on one day";
    case "maxHoursPerDay":
      return `Allow ${change.value} hours on one day instead of ${r.maxHoursPerDay}`;
    case "weeklyHours": {
      const p = problem.people.find((x) => x.id === change.personId);
      return `Let ${name(change.personId)} work up to ${change.value} hours this week instead of ${p?.maxHoursPerWeek}`;
    }
    case "available":
      return `Ask ${name(change.personId)} to work on ${DAY_NAMES[change.day]}`;
  }
}

/** Ideas to try, built from what blocked people in the explanation. */
export function candidateChanges(problem: Problem, explanations: ShortageExplanation[]): Change[] {
  const r = problem.rules;
  const rules = new Set(explanations.flatMap((e) => e.blocked.map((b) => b.rule)));
  const out: Change[] = [];
  if (rules.has("rest") && r.minRestHours > 0) out.push({ kind: "minRest", value: r.minRestHours - 1 });
  if (rules.has("daysInRow") && r.maxDaysInRow !== null) out.push({ kind: "maxDaysInRow", value: r.maxDaysInRow + 1 });
  if (rules.has("daysOff") && r.minDaysOff !== null && r.minDaysOff > 0)
    out.push({ kind: "minDaysOff", value: r.minDaysOff - 1 });
  if (rules.has("onePerDay") && r.oneShiftPerDay) out.push({ kind: "oneShiftPerDay", value: false });
  if (rules.has("maxHoursDay") && r.maxHoursPerDay !== null)
    out.push({ kind: "maxHoursPerDay", value: r.maxHoursPerDay + 2 });

  // People blocked only by their weekly hours: let them work one more shift.
  const extra = new Map<string, number>();
  for (const e of explanations) {
    const shift = problem.shifts.find((s) => s.id === e.shiftId);
    if (!shift) continue;
    for (const b of e.blocked.filter((x) => x.rule === "maxHoursWeek")) {
      for (const id of b.personIds) extra.set(id, Math.max(extra.get(id) ?? 0, shiftHours(shift)));
    }
  }
  for (const [id, hours] of [...extra].slice(0, 3)) {
    const p = problem.people.find((x) => x.id === id);
    if (p) out.push({ kind: "weeklyHours", personId: id, value: p.maxHoursPerWeek + hours });
  }

  // People with the right skill who are away that day: ask them to come in.
  const asked = new Set<string>();
  for (const e of explanations) {
    const shift = problem.shifts.find((s) => s.id === e.shiftId);
    if (!shift) continue;
    for (const id of e.notAvailableIds) {
      const key = `${id}:${shift.day}`;
      if (asked.has(key) || asked.size >= 3) continue;
      asked.add(key);
      out.push({ kind: "available", personId: id, day: shift.day });
    }
  }
  return out.slice(0, MAX_CHECKS);
}

/** Solve again with each change. Keep only proven improvements, best first. */
export function verifyChanges(
  highs: HighsLike,
  problem: Problem,
  emptyBefore: number,
  changes: Change[],
  timeLimitSeconds = 10,
): Suggestion[] {
  const out: Suggestion[] = [];
  for (const change of changes) {
    const result = minimumEmptyPlaces(highs, applyChange(problem, change), timeLimitSeconds);
    if (result.proven && result.empty !== null && result.empty < emptyBefore) {
      out.push({ change, label: describeChange(problem, change), emptyBefore, emptyAfter: result.empty });
    }
  }
  return out.sort((a, b) => a.emptyAfter - b.emptyAfter);
}
