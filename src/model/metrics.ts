// Numbers that describe how good a roster is, and a fair comparison of two
// rosters. The same numbers are used for the optimizer and the hand-made
// method, so neither side gets its own measuring stick.

import { checkRules } from "./checkRules";
import { fairnessGroups, targetOf } from "./eligibility";
import { personStats, spread, unfilledPlaces } from "./stats";
import type { Problem, Roster } from "./types";
import { FULL_TIME_HOURS, WEIGHTS } from "./weights";

export interface RosterMetrics {
  /** Places on shifts that nobody fills. */
  emptyPlaces: number;
  /** Highest minus lowest "hours as a percent of target hours", in percentage points. */
  hourSpread: number;
  /** Highest minus lowest night shifts per full time week, among people who can do nights. */
  nightSpread: number;
  /** The same for weekend shifts. */
  weekendSpread: number;
  /** Rule problems other than empty places (should always be 0). */
  ruleBreaks: number;
  /** The fairness part of the objective, with the weights from weights.ts. */
  fairnessCost: number;
}

export function measure(problem: Problem, roster: Roster): RosterMetrics {
  const stats = personStats(problem, roster);
  const groups = fairnessGroups(problem);
  const share = (members: Set<string>, value: (i: number) => number, scale: number) => {
    const values: number[] = [];
    problem.people.forEach((p, i) => {
      if (members.has(p.id)) values.push((scale * value(i)) / targetOf(p));
    });
    return values.length < 2 ? 0 : spread(values);
  };
  const hourSpread = share(groups.hours, (i) => stats[i].hours, 100);
  const nightSpread = share(groups.nights, (i) => stats[i].nights, FULL_TIME_HOURS);
  const weekendSpread = share(groups.weekends, (i) => stats[i].weekends, FULL_TIME_HOURS);
  const report = checkRules(problem, roster);
  const ruleBreaks = report.results.filter((r) => r.id !== "demand").reduce((t, r) => t + r.problems.length, 0);
  const w = Math.max(0, problem.rules.fairnessWeight);
  return {
    emptyPlaces: unfilledPlaces(problem, roster),
    hourSpread,
    nightSpread,
    weekendSpread,
    ruleBreaks,
    fairnessCost:
      w * (WEIGHTS.fairHours * hourSpread + WEIGHTS.fairNights * nightSpread + WEIGHTS.fairWeekends * weekendSpread),
  };
}

export type Outcome = "win" | "tie" | "loss";

export interface Comparison {
  optimizer: RosterMetrics;
  greedy: RosterMetrics;
  /** Result for the optimizer on each measure (lower is better for all). */
  byMetric: Record<"emptyPlaces" | "hourSpread" | "nightSpread" | "weekendSpread", Outcome>;
  /** Overall: fewer empty places first, then the lower fairness cost. */
  overall: Outcome;
}

function outcome(opt: number, greedy: number, tolerance: number): Outcome {
  if (Math.abs(opt - greedy) <= tolerance) return "tie";
  return opt < greedy ? "win" : "loss";
}

export function compare(problem: Problem, optimizerRoster: Roster, greedyRoster: Roster): Comparison {
  const optimizer = measure(problem, optimizerRoster);
  const greedy = measure(problem, greedyRoster);
  const byMetric = {
    emptyPlaces: outcome(optimizer.emptyPlaces, greedy.emptyPlaces, 0),
    hourSpread: outcome(optimizer.hourSpread, greedy.hourSpread, 0.05),
    nightSpread: outcome(optimizer.nightSpread, greedy.nightSpread, 0.005),
    weekendSpread: outcome(optimizer.weekendSpread, greedy.weekendSpread, 0.005),
  };
  const overall =
    byMetric.emptyPlaces !== "tie" ? byMetric.emptyPlaces : outcome(optimizer.fairnessCost, greedy.fairnessCost, 0.01);
  return { optimizer, greedy, byMetric, overall };
}
