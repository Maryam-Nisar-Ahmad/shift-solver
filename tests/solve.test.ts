import loadHighs from "highs";
import { beforeAll, describe, expect, it } from "vitest";
import { buildLp, type ModelPart } from "../src/model/buildLp";
import { checkRules, type RuleId } from "../src/model/checkRules";
import { solveProblem, type HighsLike } from "../src/model/solve";
import type { Problem, Rules, Shift } from "../src/model/types";
import { cafe } from "../src/presets/cafe";

let highs: HighsLike;
beforeAll(async () => {
  highs = (await loadHighs()) as unknown as HighsLike;
});

const noRules: Rules = {
  maxHoursPerDay: null,
  minRestHours: 0,
  maxDaysInRow: null,
  oneShiftPerDay: false,
  minDaysOff: null,
  fairnessWeight: 0,
};

/** One person, a few shifts that each need one person. */
function solo(shifts: Array<Partial<Shift> & Pick<Shift, "day" | "start" | "end">>, rules: Partial<Rules>, person = {}): Problem {
  return {
    title: "solo",
    people: [{ id: "ana", name: "Ana", skills: [], maxHoursPerWeek: 60, unavailableDays: [], ...person }],
    shifts: shifts.map((s, i) => ({ id: `s${i}`, name: `Shift ${i}`, required: 1, ...s })),
    rules: { ...noRules, ...rules },
  };
}

function ruleOk(problem: Problem, roster: Record<string, string[]>, id: RuleId): boolean {
  const r = checkRules(problem, roster).results.find((x) => x.id === id);
  if (!r) throw new Error(`no rule ${id}`);
  return r.ok;
}

describe("buildLp", () => {
  it("writes a readable LP model", () => {
    const lp = buildLp(solo([{ day: 0, start: "08:00", end: "16:00" }], {}));
    expect(lp).toContain("Minimize");
    expect(lp).toContain("demand_0: x_0_0 >= 1");
    expect(lp).toContain("Binary");
    expect(lp.trim().endsWith("End")).toBe(true);
  });
  it("adds slack only in the relaxed model", () => {
    const problem = solo([{ day: 0, start: "08:00", end: "16:00" }], {});
    expect(buildLp(problem)).not.toContain("u_0");
    expect(buildLp(problem, { relaxed: true })).toContain("demand_0: x_0_0 + u_0 >= 1");
  });
  it("writes a valid row when nobody can work a shift", () => {
    const problem = solo([{ day: 0, start: "08:00", end: "16:00", skill: "night" }], {});
    expect(buildLp(problem)).toContain("demand_0: 0 zero >= 1");
    const solution = solveProblem(highs, problem);
    expect(solution.status).toBe("relaxed");
    expect(solution.shortages).toEqual({ s0: 1 });
  });
});

describe("cafe with the basic rules only", () => {
  it("fills every shift and respects demand, skills, availability and weekly hours", () => {
    const parts: Partial<Record<ModelPart, boolean>> = {
      onePerDay: false,
      maxHoursDay: false,
      rest: false,
      daysInRow: false,
      daysOff: false,
    };
    const problem = cafe.problem;
    const solution = solveProblem(highs, problem, { parts });
    expect(solution.status).toBe("optimal");
    for (const id of ["known", "demand", "skill", "availability", "maxHoursWeek", "overlap"] as RuleId[]) {
      expect(ruleOk(problem, solution.roster, id), id).toBe(true);
    }
  });
});

// For every rule: a tiny case where the only way to fill all shifts breaks
// the rule. Without the rule the solver breaks it (the checker sees that).
// With the rule the solver keeps it and leaves a place empty instead.
const cases: Array<{ part: ModelPart; rule: RuleId; problem: Problem }> = [
  {
    part: "availability",
    rule: "availability",
    problem: solo([{ day: 0, start: "08:00", end: "16:00" }], {}, { unavailableDays: [0] }),
  },
  {
    part: "skill",
    rule: "skill",
    problem: solo([{ day: 0, start: "08:00", end: "16:00", skill: "night" }], {}),
  },
  {
    part: "maxHoursWeek",
    rule: "maxHoursWeek",
    problem: solo(
      [
        { day: 0, start: "08:00", end: "16:00" },
        { day: 2, start: "08:00", end: "16:00" },
      ],
      {},
      { maxHoursPerWeek: 8 },
    ),
  },
  {
    part: "maxHoursDay",
    rule: "maxHoursDay",
    problem: solo(
      [
        { day: 0, start: "06:00", end: "12:00" },
        { day: 0, start: "12:00", end: "18:00" },
      ],
      { maxHoursPerDay: 10 },
    ),
  },
  {
    part: "onePerDay",
    rule: "onePerDay",
    problem: solo(
      [
        { day: 0, start: "06:00", end: "10:00" },
        { day: 0, start: "14:00", end: "18:00" },
      ],
      { oneShiftPerDay: true },
    ),
  },
  {
    part: "rest",
    rule: "rest",
    problem: solo(
      [
        { day: 0, start: "14:00", end: "22:00" },
        { day: 1, start: "06:00", end: "14:00" },
      ],
      { minRestHours: 11 },
    ),
  },
  {
    part: "rest",
    rule: "rest",
    // Night shift across midnight, then a late shift the same day it ends.
    problem: solo(
      [
        { day: 2, start: "22:00", end: "06:00" },
        { day: 3, start: "14:00", end: "22:00" },
      ],
      { minRestHours: 11 },
    ),
  },
  {
    part: "overlap",
    rule: "overlap",
    problem: solo(
      [
        { day: 0, start: "08:00", end: "16:00" },
        { day: 0, start: "12:00", end: "20:00" },
      ],
      {},
    ),
  },
  {
    part: "daysInRow",
    rule: "daysInRow",
    problem: solo(
      [
        { day: 0, start: "08:00", end: "12:00" },
        { day: 1, start: "08:00", end: "12:00" },
        { day: 2, start: "08:00", end: "12:00" },
      ],
      { maxDaysInRow: 2 },
    ),
  },
  {
    part: "daysOff",
    rule: "daysOff",
    problem: solo(
      [
        { day: 0, start: "08:00", end: "12:00" },
        { day: 2, start: "08:00", end: "12:00" },
        { day: 4, start: "08:00", end: "12:00" },
      ],
      { minDaysOff: 5 },
    ),
  },
];

describe("each rule changes the result", () => {
  for (const c of cases) {
    it(`${c.part}: broken without the rule, kept with it`, () => {
      const without = solveProblem(highs, c.problem, { parts: { [c.part]: false } });
      expect(without.status).toBe("optimal");
      expect(ruleOk(c.problem, without.roster, c.rule)).toBe(false);

      const withRule = solveProblem(highs, c.problem);
      expect(withRule.status).toBe("relaxed");
      expect(ruleOk(c.problem, withRule.roster, c.rule)).toBe(true);
      // The relaxed plan breaks no rule except the empty places.
      const report = checkRules(c.problem, withRule.roster);
      expect(report.results.filter((r) => !r.ok).map((r) => r.id)).toEqual(["demand"]);
    });
  }
});
