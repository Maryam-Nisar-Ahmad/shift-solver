// Plain sentences for plans with empty places, computed from the data.
//
// For every shift that is short, count:
// - how many people have the skill the shift needs,
// - how many of them can not work that day,
// - how many already work this shift,
// - and for everybody else: which rule would break if they were added. This
//   uses the independent rule checker on the roster with that person added.

import { checkRules, shiftLabel, type RuleId } from "./checkRules";
import { DAY_NAMES, type Problem, type Roster } from "./types";

/** Rules that can block a person, in the order they are reported. */
const BLOCK_ORDER: RuleId[] = [
  "overlap",
  "onePerDay",
  "maxHoursWeek",
  "maxHoursDay",
  "rest",
  "daysInRow",
  "daysOff",
];

export interface Blocked {
  rule: RuleId;
  /** Names of the people this rule blocks (each person listed once, under the first rule). */
  people: string[];
  personIds: string[];
}

export interface ShortageExplanation {
  shiftId: string;
  label: string;
  required: number;
  assigned: number;
  missing: number;
  skill: string | null;
  /** People who have the skill (the whole team if no skill is needed). */
  withSkill: number;
  /** Names of people with the skill who can not work that day. */
  notAvailable: string[];
  notAvailableIds: string[];
  /** People already on this shift. */
  onShift: number;
  blocked: Blocked[];
  /** People who could be added without breaking a rule (only possible if the solver stopped early). */
  free: string[];
  sentences: string[];
}

export function listNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function blockPhrase(problem: Problem, rule: RuleId, count: number): string {
  const r = problem.rules;
  const work = count === 1 ? "works" : "work";
  switch (rule) {
    case "overlap":
      return `already ${work} a shift at the same time`;
    case "onePerDay":
      return `already ${work} another shift that day`;
    case "maxHoursWeek":
      return "would go over their weekly hours";
    case "maxHoursDay":
      return `would work more than ${r.maxHoursPerDay} hours that day`;
    case "rest":
      return `would get less than ${r.minRestHours} hours of rest between two shifts`;
    case "daysInRow":
      return `would work more than ${r.maxDaysInRow} days in a row`;
    case "daysOff":
      return `would get fewer than ${r.minDaysOff} days off`;
    default:
      return "would break a rule";
  }
}

/**
 * Which rules (other than empty places) break if this person is added to this
 * shift. Every rule except "enough people" is about one person only, so the
 * checker is run on that person alone, which is much faster.
 */
export function blockingRules(problem: Problem, roster: Roster, personId: string, shiftId: string): RuleId[] {
  const person = problem.people.find((p) => p.id === personId);
  if (!person) return ["known"];
  const own: Roster = {};
  for (const [sid, ids] of Object.entries(roster)) {
    if (ids.includes(personId)) own[sid] = [personId];
  }
  if (own[shiftId]) return ["known"]; // already on this shift
  own[shiftId] = [personId];
  const report = checkRules({ ...problem, people: [person] }, own);
  return report.results.filter((r) => !r.ok && r.id !== "demand").map((r) => r.id);
}

export function explainShortages(problem: Problem, roster: Roster): ShortageExplanation[] {
  const out: ShortageExplanation[] = [];
  for (const shift of problem.shifts) {
    const onShiftIds = roster[shift.id] ?? [];
    const assigned = onShiftIds.length;
    if (assigned >= shift.required) continue;
    const missing = shift.required - assigned;
    const skill = shift.skill || null;
    const withSkill = problem.people.filter((p) => !skill || p.skills.includes(skill));
    const notAvailable = withSkill.filter((p) => p.unavailableDays.includes(shift.day));
    const candidates = withSkill.filter(
      (p) => !p.unavailableDays.includes(shift.day) && !onShiftIds.includes(p.id),
    );

    const blockedMap = new Map<RuleId, { names: string[]; ids: string[] }>();
    const free: string[] = [];
    for (const person of candidates) {
      const rules = blockingRules(problem, roster, person.id, shift.id);
      const first = BLOCK_ORDER.find((r) => rules.includes(r));
      if (!first) {
        free.push(person.name);
        continue;
      }
      const entry = blockedMap.get(first) ?? { names: [], ids: [] };
      entry.names.push(person.name);
      entry.ids.push(person.id);
      blockedMap.set(first, entry);
    }
    const blocked: Blocked[] = BLOCK_ORDER.filter((r) => blockedMap.has(r)).map((r) => ({
      rule: r,
      people: blockedMap.get(r)!.names,
      personIds: blockedMap.get(r)!.ids,
    }));

    const label = shiftLabel(shift);
    const day = DAY_NAMES[shift.day];
    const sentences: string[] = [];
    sentences.push(`${label} is short by ${missing} of ${plural(shift.required, "person", "people")}.`);
    if (skill) {
      sentences.push(`Only ${plural(withSkill.length, "person has", "people have")} the "${skill}" skill.`);
    } else {
      sentences.push(`No skill is needed, so all ${plural(withSkill.length, "person", "people")} could take it.`);
    }
    if (notAvailable.length) {
      const names = notAvailable.map((p) => p.name);
      sentences.push(`${listNames(names)} ${names.length === 1 ? "is" : "are"} not available on ${day}.`);
    }
    if (assigned) sentences.push(`${plural(assigned, "person already works", "people already work")} this shift.`);
    for (const b of blocked) {
      sentences.push(`${listNames(b.people)} ${blockPhrase(problem, b.rule, b.people.length)}.`);
    }
    if (free.length) {
      sentences.push(`${listNames(free)} could still take it; the solver stopped before it found that.`);
    }
    out.push({
      shiftId: shift.id,
      label,
      required: shift.required,
      assigned,
      missing,
      skill,
      withSkill: withSkill.length,
      notAvailable: notAvailable.map((p) => p.name),
      notAvailableIds: notAvailable.map((p) => p.id),
      onShift: assigned,
      blocked,
      free,
      sentences,
    });
  }
  return out;
}
