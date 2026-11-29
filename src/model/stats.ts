// Plain counting on a finished roster: hours, night shifts, weekend shifts and
// worked days for each person. Used by the rule checker, the comparison and
// the page. It never calls the solver.

import { isNightShift, isWeekendShift, shiftHours } from "./time";
import { DAYS_IN_PERIOD, type Problem, type Roster, type Shift } from "./types";

export interface PersonStats {
  personId: string;
  hours: number;
  shifts: number;
  nights: number;
  weekends: number;
  /** For each day 0 to 6, true if the person starts a shift that day. */
  worked: boolean[];
  /** Hours per day, counted on the day the shift starts. */
  hoursByDay: number[];
}

/** Shifts each person works, in time order. */
export function shiftsByPerson(problem: Problem, roster: Roster): Map<string, Shift[]> {
  const byId = new Map(problem.shifts.map((s) => [s.id, s]));
  const result = new Map<string, Shift[]>(problem.people.map((p) => [p.id, []]));
  for (const [shiftId, personIds] of Object.entries(roster)) {
    const shift = byId.get(shiftId);
    if (!shift) continue;
    for (const pid of personIds) result.get(pid)?.push(shift);
  }
  for (const list of result.values()) {
    list.sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
  }
  return result;
}

export function personStats(problem: Problem, roster: Roster): PersonStats[] {
  const byPerson = shiftsByPerson(problem, roster);
  return problem.people.map((p) => {
    const list = byPerson.get(p.id) ?? [];
    const worked = new Array<boolean>(DAYS_IN_PERIOD).fill(false);
    const hoursByDay = new Array<number>(DAYS_IN_PERIOD).fill(0);
    let hours = 0;
    let nights = 0;
    let weekends = 0;
    for (const s of list) {
      const h = shiftHours(s);
      hours += h;
      hoursByDay[s.day] += h;
      worked[s.day] = true;
      if (isNightShift(s)) nights++;
      if (isWeekendShift(s)) weekends++;
    }
    return { personId: p.id, hours, shifts: list.length, nights, weekends, worked, hoursByDay };
  });
}

/** Longest run of worked days in a row. */
export function longestRun(worked: boolean[]): number {
  let best = 0;
  let run = 0;
  for (const w of worked) {
    run = w ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

/** Largest minus smallest value, 0 for an empty list. */
export function spread(values: number[]): number {
  if (values.length === 0) return 0;
  return Math.max(...values) - Math.min(...values);
}

/** Total empty places over all shifts. */
export function unfilledPlaces(problem: Problem, roster: Roster): number {
  let total = 0;
  for (const s of problem.shifts) {
    total += Math.max(0, s.required - (roster[s.id]?.length ?? 0));
  }
  return total;
}
