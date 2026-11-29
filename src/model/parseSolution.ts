// Turns the solver answer (a value for every variable) back into a roster.

import { uName, xName } from "./buildLp";
import type { Problem, Roster } from "./types";

/** Only the part of the solver answer we need: variable name to value. */
export type ColumnValues = Record<string, { Primal?: number } | undefined>;

export interface ParsedSolution {
  roster: Roster;
  shortages: Record<string, number>;
}

export function parseSolution(
  problem: Problem,
  eligible: number[][],
  columns: ColumnValues,
): ParsedSolution {
  const roster: Roster = {};
  for (const s of problem.shifts) roster[s.id] = [];
  problem.people.forEach((person, p) => {
    for (const s of eligible[p]) {
      const value = columns[xName(p, s)]?.Primal ?? 0;
      // Binary values can come back as 0.9999999, so round them.
      if (value > 0.5) roster[problem.shifts[s].id].push(person.id);
    }
  });
  const shortages: Record<string, number> = {};
  problem.shifts.forEach((shift, s) => {
    const value = Math.round(columns[uName(s)]?.Primal ?? 0);
    if (value > 0) shortages[shift.id] = value;
  });
  return { roster, shortages };
}
