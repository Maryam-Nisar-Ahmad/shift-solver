import loadHighs from "highs";
import { beforeAll, describe, expect, it } from "vitest";
import { buildLp, type ModelPart } from "../src/model/buildLp";
import { checkRules, type RuleId } from "../src/model/checkRules";
import { solveProblem, type HighsLike } from "../src/model/solve";
import { unfilledPlaces } from "../src/model/stats";
import type { Problem, Rules, Shift } from "../src/model/types";
import { cafe } from "../src/presets/cafe";
import { expectProven } from "./helpers";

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
    expect(lp).toContain("demand_0: x_0_0 = 1");
    expect(lp).toContain("Binary");
    expect(lp.trim().endsWith("End")).toBe(true);
  });
  it("adds empty place variables only when they are needed", () => {
    const problem = solo([{ day: 0, start: "08:00", end: "16:00" }], {});
    expect(buildLp(problem)).not.toContain("u_0");
    const stage1 = buildLp(problem, { mode: "minEmpty" });
    expect(stage1).toContain("demand_0: x_0_0 + u_0 = 1");
    expect(stage1).toContain("obj: u_0");
    const stage2 = buildLp(problem, { mode: "full", fixedEmpty: 1 });
    expect(stage2).toContain("empty_total: u_0 = 1");
  });
  it("writes a valid row when nobody can work a shift", () => {
    const problem = solo([{ day: 0, start: "08:00", end: "16:00", skill: "night" }], {});
    expect(buildLp(problem)).toContain("demand_0: 0 zero = 1");
    const solution = solveProblem(highs, problem);
    expectProven(solution);
    expect(solution.emptyPlaces).toBe(1);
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
    expectProven(solution);
    expect(solution.emptyPlaces).toBe(0);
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
      expectProven(without);
      expect(without.emptyPlaces).toBe(0);
      expect(ruleOk(c.problem, without.roster, c.rule)).toBe(false);

      const withRule = solveProblem(highs, c.problem);
      expectProven(withRule);
      expect(withRule.emptyPlaces).toBeGreaterThan(0);
      expect(ruleOk(c.problem, withRule.roster, c.rule)).toBe(true);
      // The relaxed plan breaks no rule except the empty places.
      const report = checkRules(c.problem, withRule.roster);
      expect(report.results.filter((r) => !r.ok).map((r) => r.id)).toEqual(["demand"]);
    });
  }
});

describe("two stage solve", () => {
  // Small cases, some with empty places and some without, with fairness on.
  const team = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      id: `p${i}`,
      name: `P${i}`,
      skills: i % 2 === 0 ? ["night"] : [],
      maxHoursPerWeek: i % 3 === 0 ? 24 : 40,
      unavailableDays: [i % 7],
    }));
  const small: Problem[] = [
    ...cases.map((c) => ({ ...c.problem, rules: { ...c.problem.rules, fairnessWeight: 5 } })),
    ...[3, 4, 5].map((n) => ({
      title: `team ${n}`,
      people: team(n),
      shifts: [0, 1, 2, 3, 4, 5, 6].flatMap((day) => [
        { id: `e${day}`, name: "Early", day, start: "06:00", end: "14:00", required: 1 },
        { id: `l${day}`, name: "Late", day, start: "14:00", end: "22:00", required: 1 },
        { id: `n${day}`, name: "Night", day, start: "22:00", end: "06:00", required: 1, skill: "night" },
      ]),
      rules: { maxHoursPerDay: 10, minRestHours: 11, maxDaysInRow: 5, oneShiftPerDay: true, minDaysOff: 2, fairnessWeight: 5 },
    })),
  ];

  it("never gets an extra empty place from the 5 percent gap", () => {
    for (const problem of small) {
      const loose = solveProblem(highs, problem);
      const exact = solveProblem(highs, problem, { mipGap: 0 });
      expect(loose.emptyPlaces, problem.title).toBe(exact.emptyPlaces);
      // The number is also true on the roster itself, counted by plain code.
      expect(unfilledPlaces(problem, loose.roster), problem.title).toBe(loose.emptyPlaces);
      expect(unfilledPlaces(problem, exact.roster), problem.title).toBe(exact.emptyPlaces);
      // And the roster breaks no rule other than the empty places.
      const broken = checkRules(problem, loose.roster).results.filter((r) => !r.ok).map((r) => r.id);
      expect(broken.filter((id) => id !== "demand"), problem.title).toEqual([]);
      expectProven(loose);
      expect(exact.quality).toBe("optimal");
    }
  });

  it("keeps the cafe objective within 5 percent of the exact best", () => {
    const loose = solveProblem(highs, cafe.problem);
    const exact = solveProblem(highs, cafe.problem, { mipGap: 0 });
    expectProven(loose);
    expect(exact.quality).toBe("optimal");
    expect(loose.objective!).toBeLessThanOrEqual(exact.objective! * 1.05 + 1e-9);
    console.log(`[gap] cafe objective at 5 percent gap = ${loose.objective!.toFixed(2)}, exact = ${exact.objective!.toFixed(2)}`);
  });
});
