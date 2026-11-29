// A simple hand-made method, the way a careful person might fill a roster:
// 1. Take the shifts that the fewest people can work first (they are the hardest).
// 2. Give each place to the person who has the lowest share of their target
//    hours so far (ties: fewer night or weekend shifts, then list order).
// 3. Never break a hard rule: a person is only used if the rule checker says
//    the roster stays valid with them on that shift.
// It never goes back to change an earlier choice. That is the difference to
// the optimizer, which looks at all choices at once.

import { canWork, targetOf } from "./eligibility";
import { blockingRules } from "./explain";
import { isNightShift, isWeekendShift, shiftHours } from "./time";
import type { Problem, Roster } from "./types";

export function greedyRoster(problem: Problem): Roster {
  const roster: Roster = {};
  for (const s of problem.shifts) roster[s.id] = [];
  const hours = new Map(problem.people.map((p) => [p.id, 0]));
  const nights = new Map(problem.people.map((p) => [p.id, 0]));
  const weekends = new Map(problem.people.map((p) => [p.id, 0]));
  const order = new Map(problem.people.map((p, i) => [p.id, i]));

  const eligibleCount = new Map(
    problem.shifts.map((s) => [s.id, problem.people.filter((p) => canWork(p, s)).length]),
  );
  const shifts = [...problem.shifts].sort(
    (a, b) =>
      eligibleCount.get(a.id)! - eligibleCount.get(b.id)! ||
      b.required - a.required ||
      a.day - b.day ||
      a.start.localeCompare(b.start),
  );

  for (const shift of shifts) {
    const h = shiftHours(shift);
    const night = isNightShift(shift);
    const weekend = isWeekendShift(shift);
    for (let place = 0; place < shift.required; place++) {
      const candidates = problem.people.filter(
        (p) =>
          targetOf(p) > 0 &&
          canWork(p, shift) &&
          !roster[shift.id].includes(p.id) &&
          blockingRules(problem, roster, p.id, shift.id).length === 0,
      );
      if (candidates.length === 0) break; // this place stays empty
      const share = (id: string, map: Map<string, number>, t: number) => map.get(id)! / t;
      candidates.sort((a, b) => {
        const ta = targetOf(a);
        const tb = targetOf(b);
        const byHours = share(a.id, hours, ta) - share(b.id, hours, tb);
        if (Math.abs(byHours) > 1e-9) return byHours;
        if (night) {
          const n = share(a.id, nights, ta) - share(b.id, nights, tb);
          if (Math.abs(n) > 1e-9) return n;
        }
        if (weekend) {
          const w = share(a.id, weekends, ta) - share(b.id, weekends, tb);
          if (Math.abs(w) > 1e-9) return w;
        }
        return order.get(a.id)! - order.get(b.id)!;
      });
      const chosen = candidates[0];
      roster[shift.id].push(chosen.id);
      hours.set(chosen.id, hours.get(chosen.id)! + h);
      if (night) nights.set(chosen.id, nights.get(chosen.id)! + 1);
      if (weekend) weekends.set(chosen.id, weekends.get(chosen.id)! + 1);
    }
  }
  return roster;
}
