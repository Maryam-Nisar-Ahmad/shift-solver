// Turns a Problem into a mixed integer linear program written as text in the
// CPLEX LP format, which the HiGHS solver reads.
//
// Main variable: x_p_s is 1 if person number p works shift number s, else 0.
// Helper variable: w_p_d is 1 if person p may work on day d (needed for the
// "days in a row" and "days off" rules).
// u_s is the number of empty places on shift s. It only exists when some
// places can not be filled.
//
// The solve has two stages (see solve.ts):
// Stage 1 ("minEmpty"): find the smallest possible number of empty places.
// Stage 2 ("full"): keep exactly that number of empty places and make the
// plan as fair and pleasant as possible.
// Fairness: hmax and hmin hold the highest and lowest "hours as a share of
// target" over all people (in percent). Same for nights (nmax, nmin) and
// weekends (emax, emin). The objective makes the gaps small.

import { canWork, fairnessGroups, targetOf } from "./eligibility";
import { isNightShift, isWeekendShift, restGapHours, shiftHours } from "./time";
import { DAYS_IN_PERIOD, type Problem } from "./types";
import { FULL_TIME_HOURS, WEIGHTS } from "./weights";

/** Parts of the model. Tests switch single parts off to prove each one matters. */
export type ModelPart =
  | "availability"
  | "skill"
  | "overlap"
  | "onePerDay"
  | "maxHoursWeek"
  | "maxHoursDay"
  | "rest"
  | "daysInRow"
  | "daysOff";

export interface BuildOptions {
  /** "minEmpty" for stage 1, "full" (the default) for stage 2. */
  mode?: "minEmpty" | "full";
  /** Stage 2 only: the number of empty places found in stage 1. */
  fixedEmpty?: number;
  /** Set a part to false to leave it out of the model. */
  parts?: Partial<Record<ModelPart, boolean>>;
}

export const xName = (p: number, s: number) => `x_${p}_${s}`;
export const wName = (p: number, d: number) => `w_${p}_${d}`;
export const uName = (s: number) => `u_${s}`;

type Terms = Array<[number, string]>;

function num(n: number): string {
  // Short, exact enough number text, never in exponent form.
  return String(Math.round(n * 1e6) / 1e6);
}

/** Writes a sum such as "8 x_0_1 + 8 x_0_2", wrapped over short lines. */
function sum(terms: Terms): string {
  if (terms.length === 0) return "0 zero";
  const parts = terms.map(([c, v], i) => {
    const abs = Math.abs(c);
    const text = abs === 1 ? v : `${num(abs)} ${v}`;
    if (i === 0) return c < 0 ? `- ${text}` : text;
    return `${c < 0 ? "-" : "+"} ${text}`;
  });
  const lines: string[] = [];
  for (let i = 0; i < parts.length; i += 8) lines.push(parts.slice(i, i + 8).join(" "));
  return lines.join("\n   ");
}

export interface LpModel {
  lp: string;
  /** For each person index, the shift indexes they could be put on. */
  eligible: number[][];
}

export function buildLpModel(problem: Problem, options: BuildOptions = {}): LpModel {
  const { people, shifts, rules } = problem;
  const on = (part: ModelPart) => options.parts?.[part] !== false;
  const minEmpty = options.mode === "minEmpty";
  const full = !minEmpty;
  const fixedEmpty = full ? Math.max(0, options.fixedEmpty ?? 0) : 0;
  const withSlack = minEmpty || fixedEmpty > 0;
  const hours = shifts.map(shiftHours);

  // Which person may be put on which shift at all (skill and availability).
  const eligible: number[][] = people.map((person) =>
    shifts
      .map((s, si) => ({ s, si }))
      .filter(({ s }) => {
        if (on("skill") && on("availability")) return canWork(person, s);
        if (on("skill") && s.skill && !person.skills.includes(s.skill)) return false;
        if (on("availability") && person.unavailableDays.includes(s.day)) return false;
        return true;
      })
      .map(({ si }) => si),
  );

  const objective: Terms = [];
  const rows: string[] = [];
  const binaries: string[] = [];
  const bounds: string[] = [];
  const generals: string[] = [];
  let usesZero = false;
  const row = (name: string, terms: Terms, sense: string, rhs: number) => {
    if (terms.length === 0) usesZero = true;
    rows.push(` ${name}: ${sum(terms)} ${sense} ${num(rhs)}`);
  };

  people.forEach((person, p) => {
    for (const s of eligible[p]) {
      binaries.push(xName(p, s));
      // A shift on a day the person wished to have free costs a little.
      if (full && person.preferredDaysOff?.includes(shifts[s].day)) objective.push([WEIGHTS.preference, xName(p, s)]);
    }
  });

  // Demand: every shift gets exactly the number of people it needs, minus its
  // empty places. (Exactly, not "at least": extra people on a full shift help nobody.)
  const slackTerms: Terms = [];
  shifts.forEach((shift, s) => {
    const terms: Terms = [];
    people.forEach((_, p) => {
      if (eligible[p].includes(s)) terms.push([1, xName(p, s)]);
    });
    if (withSlack) {
      terms.push([1, uName(s)]);
      bounds.push(` 0 <= ${uName(s)} <= ${shift.required}`);
      generals.push(uName(s));
      slackTerms.push([1, uName(s)]);
    }
    row(`demand_${s}`, terms, "=", shift.required);
  });
  // Stage 1 minimizes the empty places. Stage 2 keeps their number fixed, so
  // the 5 percent gap of stage 2 can never cost an extra empty place.
  if (minEmpty) objective.push(...slackTerms);
  if (full && fixedEmpty > 0) row("empty_total", slackTerms, "=", fixedEmpty);

  // Day helpers are needed for "days in a row" and "days off".
  const useInRow = on("daysInRow") && rules.maxDaysInRow !== null && rules.maxDaysInRow < DAYS_IN_PERIOD;
  const useDaysOff = on("daysOff") && rules.minDaysOff !== null && rules.minDaysOff > 0;
  const useW = useInRow || useDaysOff;

  people.forEach((person, p) => {
    const mine = eligible[p];

    // Max hours in the week.
    if (on("maxHoursWeek")) {
      row(`week_${p}`, mine.map((s) => [hours[s], xName(p, s)]), "<=", person.maxHoursPerWeek);
    }

    // Overtime: hours above the target cost a little.
    const target = targetOf(person);
    const total = mine.reduce((t, s) => t + hours[s], 0);
    if (full && total > target && mine.length > 0) {
      const o = `o_${p}`;
      row(`over_${p}`, [...mine.map((s): [number, string] => [hours[s], xName(p, s)]), [-1, o]], "<=", target);
      bounds.push(` ${o} >= 0`);
      objective.push([WEIGHTS.overtime, o]);
    }

    for (let d = 0; d < DAYS_IN_PERIOD; d++) {
      const today = mine.filter((s) => shifts[s].day === d);
      if (today.length === 0) {
        if (useW) bounds.push(` ${wName(p, d)} = 0`);
        continue;
      }
      // Max hours on one day.
      if (on("maxHoursDay") && rules.maxHoursPerDay !== null) {
        const dayTotal = today.reduce((t, s) => t + hours[s], 0);
        if (dayTotal > rules.maxHoursPerDay) {
          row(`day_${p}_${d}`, today.map((s) => [hours[s], xName(p, s)]), "<=", rules.maxHoursPerDay);
        }
      }
      // At most one shift per day. When day helpers exist this row also
      // links them: the shifts of the day add up to at most w.
      const onePerDay = on("onePerDay") && rules.oneShiftPerDay;
      if (onePerDay && useW) {
        row(`one_${p}_${d}`, [...today.map((s): [number, string] => [1, xName(p, s)]), [-1, wName(p, d)]], "<=", 0);
      } else {
        if (onePerDay && today.length > 1) {
          row(`one_${p}_${d}`, today.map((s) => [1, xName(p, s)]), "<=", 1);
        }
        if (useW) {
          for (const s of today) row(`link_${p}_${s}`, [[1, xName(p, s)], [-1, wName(p, d)]], "<=", 0);
        }
      }
    }

    if (useW) {
      for (let d = 0; d < DAYS_IN_PERIOD; d++) binaries.push(wName(p, d));
    }

    // Max days in a row: in every window of N + 1 days, at most N worked days.
    if (useInRow && rules.maxDaysInRow !== null) {
      const n = rules.maxDaysInRow;
      for (let start = 0; start + n < DAYS_IN_PERIOD; start++) {
        const terms: Terms = [];
        for (let d = start; d <= start + n; d++) terms.push([1, wName(p, d)]);
        row(`row_${p}_${start}`, terms, "<=", n);
      }
    }

    // Days off: at most 7 minus N worked days.
    if (useDaysOff && rules.minDaysOff !== null) {
      const terms: Terms = [];
      for (let d = 0; d < DAYS_IN_PERIOD; d++) terms.push([1, wName(p, d)]);
      row(`off_${p}`, terms, "<=", DAYS_IN_PERIOD - rules.minDaysOff);
    }

    // Rest and overlap: two shifts that are too close can not both be worked.
    for (let i = 0; i < mine.length; i++) {
      for (let j = i + 1; j < mine.length; j++) {
        const a = mine[i];
        const b = mine[j];
        const gap = restGapHours(shifts[a], shifts[b]);
        const clash =
          (on("overlap") && gap < 0) || (on("rest") && rules.minRestHours > 0 && gap < rules.minRestHours);
        if (clash) row(`rest_${p}_${a}_${b}`, [[1, xName(p, a)], [1, xName(p, b)]], "<=", 1);
      }
    }
  });

  // Fairness. For each person a "share" is a sum over their shifts, scaled by
  // their target hours. Every share must lie between the "min" and "max"
  // variables, and the gap between them costs money.
  const weight = Math.max(0, rules.fairnessWeight);
  if (full && weight > 0) {
    const groups = fairnessGroups(problem);
    const target = people.map(targetOf);
    const spread = (
      key: string,
      members: Set<string>,
      amount: (s: number) => number,
      scale: number,
      cost: number,
    ) => {
      const list = people.map((person, p) => ({ person, p })).filter(({ person }) => members.has(person.id));
      if (list.length < 2) return;
      const hi = `${key}max`;
      const lo = `${key}min`;
      for (const { p } of list) {
        const terms: Terms = eligible[p]
          .filter((s) => amount(s) !== 0)
          .map((s): [number, string] => [(scale * amount(s)) / target[p], xName(p, s)]);
        row(`${key}hi_${p}`, [...terms, [-1, hi]], "<=", 0);
        row(`${key}lo_${p}`, [...terms, [-1, lo]], ">=", 0);
      }
      bounds.push(` ${hi} >= 0`, ` ${lo} >= 0`);
      objective.push([weight * cost, hi], [-weight * cost, lo]);
    };
    // Hours as a percent of the person's target hours.
    spread("h", groups.hours, (s) => hours[s], 100, WEIGHTS.fairHours);
    // Night and weekend shifts per full time week.
    spread("n", groups.nights, (s) => (isNightShift(shifts[s]) ? 1 : 0), FULL_TIME_HOURS, WEIGHTS.fairNights);
    spread("e", groups.weekends, (s) => (isWeekendShift(shifts[s]) ? 1 : 0), FULL_TIME_HOURS, WEIGHTS.fairWeekends);
  }

  if (objective.length === 0) usesZero = true;
  if (usesZero) bounds.push(" zero = 0");

  const lines = [
    "\\ Shift Solver model",
    "Minimize",
    ` obj: ${objective.length ? sum(objective) : "0 zero"}`,
    "Subject To",
    ...rows,
  ];
  if (bounds.length) lines.push("Bounds", ...bounds);
  if (generals.length) lines.push("Generals", ...wrap(generals));
  if (binaries.length) lines.push("Binary", ...wrap(binaries));
  lines.push("End");
  return { lp: lines.join("\n") + "\n", eligible };
}

function wrap(names: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < names.length; i += 10) out.push(" " + names.slice(i, i + 10).join(" "));
  return out;
}

/** The LP text for a problem. */
export function buildLp(problem: Problem, options: BuildOptions = {}): string {
  return buildLpModel(problem, options).lp;
}
