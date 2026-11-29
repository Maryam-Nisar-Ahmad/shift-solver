// Who could work which shift at all, before any rule about hours or rest.

import { isNightShift, isWeekendShift } from "./time";
import type { Person, Problem, Shift } from "./types";

/** True if the person has the skill the shift needs and is available that day. */
export function canWork(person: Person, shift: Shift): boolean {
  if (shift.skill && !person.skills.includes(shift.skill)) return false;
  return !person.unavailableDays.includes(shift.day);
}

/** Target hours of a person: their own number, or their weekly maximum. */
export function targetOf(person: Person): number {
  const t = person.targetHours ?? person.maxHoursPerWeek;
  return Math.min(t, person.maxHoursPerWeek);
}

export interface FairnessGroups {
  /** People who are compared on hours: target above 0 and some shift they can work. */
  hours: Set<string>;
  /** People who could work at least one night shift. */
  nights: Set<string>;
  /** People who could work at least one weekend shift. */
  weekends: Set<string>;
}

export function fairnessGroups(problem: Problem): FairnessGroups {
  const groups: FairnessGroups = { hours: new Set(), nights: new Set(), weekends: new Set() };
  for (const p of problem.people) {
    if (targetOf(p) <= 0) continue;
    const mine = problem.shifts.filter((s) => canWork(p, s));
    if (mine.length > 0) groups.hours.add(p.id);
    if (mine.some(isNightShift)) groups.nights.add(p.id);
    if (mine.some(isWeekendShift)) groups.weekends.add(p.id);
  }
  return groups;
}
