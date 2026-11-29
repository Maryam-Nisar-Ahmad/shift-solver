// Independent rule checker. It looks at a finished roster and tests every rule
// with plain code. It does not use the solver at all, so it is a fair second
// opinion on whatever the solver (or the hand-made method) produced.

import { longestRun, personStats, shiftsByPerson } from "./stats";
import { restGapHours } from "./time";
import { DAY_NAMES, DAYS_IN_PERIOD, type Problem, type Roster, type Shift } from "./types";

export type RuleId =
  | "known"
  | "demand"
  | "skill"
  | "availability"
  | "overlap"
  | "onePerDay"
  | "maxHoursWeek"
  | "maxHoursDay"
  | "rest"
  | "daysInRow"
  | "daysOff";

export interface RuleResult {
  id: RuleId;
  label: string;
  /** False if the rule is switched off. Then it is not checked. */
  active: boolean;
  ok: boolean;
  /** How many single checks were done for this rule. */
  checks: number;
  problems: string[];
}

export interface CheckReport {
  ok: boolean;
  results: RuleResult[];
  totalChecks: number;
  totalProblems: number;
}

export function shiftLabel(s: Shift): string {
  return `${DAY_NAMES[s.day]} ${s.name} (${s.start} to ${s.end})`;
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

export function checkRules(problem: Problem, roster: Roster): CheckReport {
  const { people, shifts, rules } = problem;
  const personById = new Map(people.map((p) => [p.id, p]));
  const shiftById = new Map(shifts.map((s) => [s.id, s]));
  const nameOf = (id: string) => personById.get(id)?.name ?? id;
  const results: RuleResult[] = [];
  const add = (id: RuleId, label: string, active: boolean) => {
    const r: RuleResult = { id, label, active, ok: true, checks: 0, problems: [] };
    results.push(r);
    return r;
  };
  const fail = (r: RuleResult, text: string) => {
    r.ok = false;
    r.problems.push(text);
  };

  // 0. The roster only names real people and real shifts, each person once.
  const known = add("known", "Roster only uses real people and shifts", true);
  for (const [shiftId, ids] of Object.entries(roster)) {
    known.checks++;
    if (!shiftById.has(shiftId)) fail(known, `Unknown shift "${shiftId}".`);
    const seen = new Set<string>();
    for (const pid of ids) {
      known.checks++;
      if (!personById.has(pid)) fail(known, `Unknown person "${pid}".`);
      if (seen.has(pid)) fail(known, `${nameOf(pid)} is listed twice on one shift.`);
      seen.add(pid);
    }
  }

  // 1. Every shift has enough people.
  const demand = add("demand", "Every shift has enough people", true);
  for (const s of shifts) {
    demand.checks++;
    const have = roster[s.id]?.length ?? 0;
    if (have < s.required) {
      fail(demand, `${shiftLabel(s)} has ${have} of ${s.required} people.`);
    }
  }

  // 2. Everyone on a shift has the skill it needs.
  const skill = add("skill", "Everyone has the skill their shift needs", true);
  // 3. Nobody works on a day they cannot work.
  const avail = add("availability", "Nobody works on a day they marked as not available", true);
  for (const s of shifts) {
    for (const pid of roster[s.id] ?? []) {
      const p = personById.get(pid);
      if (!p) continue;
      skill.checks++;
      if (s.skill && !p.skills.includes(s.skill)) {
        fail(skill, `${p.name} works ${shiftLabel(s)} but lacks the "${s.skill}" skill.`);
      }
      avail.checks++;
      if (p.unavailableDays.includes(s.day)) {
        fail(avail, `${p.name} works on ${DAY_NAMES[s.day]} but is not available that day.`);
      }
    }
  }

  const byPerson = shiftsByPerson(problem, roster);
  const stats = new Map(personStats(problem, roster).map((st) => [st.personId, st]));

  // 4. Nobody works two shifts at the same time.
  const overlap = add("overlap", "Nobody works two shifts at the same time", true);
  // 7. Enough rest between shifts.
  const rest = add(
    "rest",
    `At least ${fmt(rules.minRestHours)} hours of rest between two shifts`,
    rules.minRestHours > 0,
  );
  for (const p of people) {
    const list = byPerson.get(p.id) ?? [];
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const gap = restGapHours(list[i], list[j]);
        overlap.checks++;
        if (gap < 0) {
          fail(overlap, `${p.name} works ${shiftLabel(list[i])} and ${shiftLabel(list[j])} at the same time.`);
          continue;
        }
        if (rest.active) {
          rest.checks++;
          if (gap < rules.minRestHours) {
            fail(
              rest,
              `${p.name} has only ${fmt(gap)} hours of rest between ${shiftLabel(list[i])} and ${shiftLabel(list[j])}.`,
            );
          }
        }
      }
    }
  }

  // 5. At most one shift per day.
  const onePerDay = add("onePerDay", "At most one shift per person per day", rules.oneShiftPerDay);
  // 6. Weekly and daily hour limits.
  const week = add("maxHoursWeek", "Nobody works more than their weekly hours", true);
  const day = add(
    "maxHoursDay",
    `Nobody works more than ${fmt(rules.maxHoursPerDay ?? 0)} hours on one day`,
    rules.maxHoursPerDay !== null,
  );
  // 8. Days in a row.
  const inRow = add(
    "daysInRow",
    `Nobody works more than ${rules.maxDaysInRow ?? 0} days in a row`,
    rules.maxDaysInRow !== null,
  );
  // 9. Days off.
  const daysOff = add(
    "daysOff",
    `Everyone gets at least ${rules.minDaysOff ?? 0} days off`,
    rules.minDaysOff !== null,
  );

  for (const p of people) {
    const st = stats.get(p.id);
    const list = byPerson.get(p.id) ?? [];
    if (!st) continue;

    if (onePerDay.active) {
      for (let d = 0; d < DAYS_IN_PERIOD; d++) {
        onePerDay.checks++;
        const count = list.filter((s) => s.day === d).length;
        if (count > 1) fail(onePerDay, `${p.name} has ${count} shifts on ${DAY_NAMES[d]}.`);
      }
    }

    week.checks++;
    if (st.hours > p.maxHoursPerWeek + 1e-9) {
      fail(week, `${p.name} works ${fmt(st.hours)} hours, but the limit is ${fmt(p.maxHoursPerWeek)}.`);
    }

    if (day.active && rules.maxHoursPerDay !== null) {
      for (let d = 0; d < DAYS_IN_PERIOD; d++) {
        day.checks++;
        if (st.hoursByDay[d] > rules.maxHoursPerDay + 1e-9) {
          fail(day, `${p.name} works ${fmt(st.hoursByDay[d])} hours on ${DAY_NAMES[d]}.`);
        }
      }
    }

    if (inRow.active && rules.maxDaysInRow !== null) {
      inRow.checks++;
      const run = longestRun(st.worked);
      if (run > rules.maxDaysInRow) fail(inRow, `${p.name} works ${run} days in a row.`);
    }

    if (daysOff.active && rules.minDaysOff !== null) {
      daysOff.checks++;
      const free = st.worked.filter((w) => !w).length;
      if (free < rules.minDaysOff) fail(daysOff, `${p.name} has only ${free} days off.`);
    }
  }

  const totalChecks = results.reduce((sum, r) => sum + r.checks, 0);
  const totalProblems = results.reduce((sum, r) => sum + r.problems.length, 0);
  return { ok: totalProblems === 0, results, totalChecks, totalProblems };
}
