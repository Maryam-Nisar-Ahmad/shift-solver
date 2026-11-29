// Turns the solver answer (a value for every variable) back into a roster.

import { uName, xName } from "./buildLp";
import type { Problem, Roster } from "./types";

export interface ParsedSolution {
  roster: Roster;
  shortages: Record<string, number>;
}

/** `valueOf` gives the value of a variable by name, 0 if it is not in the model. */
export function parseSolution(
  problem: Problem,
  eligible: number[][],
  valueOf: (name: string) => number,
): ParsedSolution {
  const roster: Roster = {};
  for (const s of problem.shifts) roster[s.id] = [];
  problem.people.forEach((person, p) => {
    for (const s of eligible[p]) {
      // Binary values can come back as 0.9999999, so round them.
      if (valueOf(xName(p, s)) > 0.5) roster[problem.shifts[s].id].push(person.id);
    }
  });
  const shortages: Record<string, number> = {};
  problem.shifts.forEach((shift, s) => {
    const value = Math.round(valueOf(uName(s)));
    if (value > 0) shortages[shift.id] = value;
  });
  return { roster, shortages };
}
