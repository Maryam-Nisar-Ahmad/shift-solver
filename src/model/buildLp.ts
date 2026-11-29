// Turns a Problem into a mixed integer linear program written as text in the
// CPLEX LP format, which the HiGHS solver reads.
//
// Main variable: x_p_s is 1 if person number p works shift number s, else 0.
// Helper variable: w_p_d is 1 if person p may work on day d (needed for the
// "days in a row" and "days off" rules).
// Relaxed model only: u_s is the number of empty places on shift s.

import { restGapHours, shiftHours } from "./time";
import { DAYS_IN_PERIOD, type Problem } from "./types";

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
  /** Allow empty places on shifts, at a very high cost. */
  relaxed?: boolean;
  /** Set a part to false to leave it out of the model. */
  parts?: Partial<Record<ModelPart, boolean>>;
}

// Objective weights. They are kept here, in one place, so they are easy to see.
export const WEIGHTS = {
  /** Cost of one worked hour. Keeps the plan lean: no extra people on a shift. */
  hour: 0.01,
  /** Cost of one empty place in the relaxed model. Far bigger than everything else. */
  shortage: 1000,
};

export const xName = (p: number, s: number) => `x_${p}_${s}`;
export const wName = (p: number, d: number) => `w_${p}_${d}`;
export const uName = (s: number) => `u_${s}`;

function num(n: number): string {
  // Short, exact enough number text, never in exponent form.
  return String(Math.round(n * 1e6) / 1e6);
}

/** Writes a sum such as "8 x_0_1 + 8 x_0_2", wrapped over short lines. */
function sum(terms: Array<[number, string]>): string {
  if (terms.length === 0) return "0 zero";
  const parts = terms.map(([c, v], i) => {
    const sign = c < 0 ? "-" : i === 0 ? "" : "+";
    const abs = Math.abs(c);
    const text = abs === 1 ? v : `${num(abs)} ${v}`;
    return i === 0 ? `${sign}${sign ? " " : ""}${text}` : `${sign} ${text}`;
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
  const hours = shifts.map(shiftHours);

  // Which person may be put on which shift at all (skill and availability).
  const eligible: number[][] = people.map((person) =>
    shifts
      .map((s, si) => ({ s, si }))
      .filter(({ s }) => !(on("skill") && s.skill && !person.skills.includes(s.skill)))
      .filter(({ s }) => !(on("availability") && person.unavailableDays.includes(s.day)))
      .map(({ si }) => si),
  );

  const objective: Array<[number, string]> = [];
  const rows: string[] = [];
  const binaries: string[] = [];
  const bounds: string[] = [];
  const generals: string[] = [];
  let usesZero = false;
  const row = (name: string, terms: Array<[number, string]>, sense: string, rhs: number) => {
    if (terms.length === 0) usesZero = true;
    rows.push(` ${name}: ${sum(terms)} ${sense} ${num(rhs)}`);
  };

  people.forEach((_, p) => {
    for (const s of eligible[p]) {
      binaries.push(xName(p, s));
      objective.push([WEIGHTS.hour * hours[s], xName(p, s)]);
    }
  });

  // Demand: every shift gets enough people.
  shifts.forEach((shift, s) => {
    const terms: Array<[number, string]> = [];
    people.forEach((_, p) => {
      if (eligible[p].includes(s)) terms.push([1, xName(p, s)]);
    });
    if (options.relaxed) {
      terms.push([1, uName(s)]);
      bounds.push(` 0 <= ${uName(s)} <= ${shift.required}`);
      generals.push(uName(s));
      objective.push([WEIGHTS.shortage, uName(s)]);
    }
    row(`demand_${s}`, terms, ">=", shift.required);
  });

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

    for (let d = 0; d < DAYS_IN_PERIOD; d++) {
      const today = mine.filter((s) => shifts[s].day === d);
      if (today.length === 0) {
        if (useW) bounds.push(` ${wName(p, d)} = 0`);
        continue;
      }
      // Max hours on one day.
      if (on("maxHoursDay") && rules.maxHoursPerDay !== null) {
        const total = today.reduce((t, s) => t + hours[s], 0);
        if (total > rules.maxHoursPerDay) {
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
        const terms: Array<[number, string]> = [];
        for (let d = start; d <= start + n; d++) terms.push([1, wName(p, d)]);
        row(`row_${p}_${start}`, terms, "<=", n);
      }
    }

    // Days off: at most 7 minus N worked days.
    if (useDaysOff && rules.minDaysOff !== null) {
      const terms: Array<[number, string]> = [];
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
