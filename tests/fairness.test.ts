import loadHighs from "highs";
import { beforeAll, describe, expect, it } from "vitest";
import { checkRules } from "../src/model/checkRules";
import { targetOf } from "../src/model/eligibility";
import { solveProblem, type HighsLike } from "../src/model/solve";
import { personStats, spread } from "../src/model/stats";
import type { Problem } from "../src/model/types";
import { cafe } from "../src/presets/cafe";

let highs: HighsLike;
beforeAll(async () => {
  highs = (await loadHighs()) as unknown as HighsLike;
});

function withWeight(problem: Problem, fairnessWeight: number): Problem {
  return { ...problem, rules: { ...problem.rules, fairnessWeight } };
}

/** Spread of "hours as a percent of target hours", in percentage points. */
function shareSpread(problem: Problem, roster: Record<string, string[]>): number {
  const stats = personStats(problem, roster);
  return spread(problem.people.map((p, i) => (100 * stats[i].hours) / targetOf(p)));
}

describe("fairness", () => {
  it("lowers the hour spread when the fairness weight goes up", () => {
    const off = solveProblem(highs, withWeight(cafe.problem, 0), { mipGap: 0 });
    const on = solveProblem(highs, withWeight(cafe.problem, 10), { mipGap: 0 });
    // Exact solves (gap 0), so the comparison is not blurred by the gap.
    expect(off.quality).toBe("optimal");
    expect(on.quality).toBe("optimal");
    expect(checkRules(cafe.problem, off.roster).ok).toBe(true);
    expect(checkRules(cafe.problem, on.roster).ok).toBe(true);
    const before = shareSpread(cafe.problem, off.roster);
    const after = shareSpread(cafe.problem, on.roster);
    console.log(`[fairness] cafe share spread: weight 0 = ${before.toFixed(1)} points, weight 10 = ${after.toFixed(1)} points`);
    expect(after).toBeLessThan(before);
  });

  it("does not push part timers up to full time hours", () => {
    // Mia has a target of 18 hours, Lena of 40. Fair means a similar share of
    // their own target, not the same number of hours.
    const solution = solveProblem(highs, withWeight(cafe.problem, 10));
    const stats = personStats(cafe.problem, solution.roster);
    const byId = new Map(cafe.problem.people.map((p, i) => [p.id, { p, st: stats[i] }]));
    const mia = byId.get("mia")!;
    const lena = byId.get("lena")!;
    expect(mia.st.hours).toBeLessThan(lena.st.hours);
    const miaShare = mia.st.hours / targetOf(mia.p);
    const lenaShare = lena.st.hours / targetOf(lena.p);
    expect(Math.abs(miaShare - lenaShare)).toBeLessThanOrEqual(0.35);
  });

  it("uses target hours below the maximum when given", () => {
    const problem: Problem = {
      ...cafe.problem,
      people: cafe.problem.people.map((p) => (p.id === "lena" ? { ...p, targetHours: 24 } : p)),
    };
    expect(targetOf(problem.people[0])).toBe(24);
    const solution = solveProblem(highs, problem);
    expect(checkRules(problem, solution.roster).ok).toBe(true);
  });
});
