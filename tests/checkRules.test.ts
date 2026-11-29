import { describe, expect, it } from "vitest";
import { checkRules, type CheckReport } from "../src/model/checkRules";
import type { Problem, Roster } from "../src/model/types";

// A tiny team: Ana can do nights, Ben and Cem cannot.
function tinyProblem(): Problem {
  return {
    title: "tiny",
    people: [
      { id: "ana", name: "Ana", skills: ["night"], maxHoursPerWeek: 40, unavailableDays: [] },
      { id: "ben", name: "Ben", skills: [], maxHoursPerWeek: 40, unavailableDays: [] },
      { id: "cem", name: "Cem", skills: [], maxHoursPerWeek: 40, unavailableDays: [] },
    ],
    shifts: [
      { id: "mon-e", name: "Early", day: 0, start: "06:00", end: "14:00", required: 1 },
      { id: "mon-l", name: "Late", day: 0, start: "14:00", end: "22:00", required: 1 },
      { id: "mon-n", name: "Night", day: 0, start: "22:00", end: "06:00", required: 1, skill: "night" },
      { id: "tue-e", name: "Early", day: 1, start: "06:00", end: "14:00", required: 1 },
      { id: "tue-l", name: "Late", day: 1, start: "14:00", end: "22:00", required: 1 },
    ],
    rules: {
      maxHoursPerDay: 10,
      minRestHours: 11,
      maxDaysInRow: 5,
      oneShiftPerDay: true,
      minDaysOff: 2,
      fairnessWeight: 0,
    },
  };
}

function goodRoster(): Roster {
  return {
    "mon-e": ["ben"],
    "mon-l": ["cem"],
    "mon-n": ["ana"],
    "tue-e": ["ben"],
    "tue-l": ["cem"],
  };
}

function failing(report: CheckReport): string[] {
  return report.results.filter((r) => !r.ok).map((r) => r.id);
}

describe("checkRules", () => {
  it("accepts a valid roster", () => {
    const report = checkRules(tinyProblem(), goodRoster());
    expect(failing(report)).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.totalChecks).toBeGreaterThan(20);
  });

  it("finds a missing person", () => {
    const roster = { ...goodRoster(), "tue-l": [] };
    const report = checkRules(tinyProblem(), roster);
    expect(failing(report)).toEqual(["demand"]);
    expect(report.results.find((r) => r.id === "demand")?.problems[0]).toContain(
      "Tuesday Late (14:00 to 22:00) has 0 of 1 people",
    );
  });

  it("finds a missing skill", () => {
    const problem = tinyProblem();
    problem.rules.minRestHours = 0;
    const roster = { ...goodRoster(), "mon-n": ["cem"], "mon-l": ["ana"] };
    expect(failing(checkRules(problem, roster))).toEqual(["skill"]);
  });

  it("finds work on a day off", () => {
    const problem = tinyProblem();
    problem.people[2].unavailableDays = [1];
    expect(failing(checkRules(problem, goodRoster()))).toEqual(["availability"]);
  });

  it("finds too little rest after a night shift across midnight", () => {
    // Ana ends Monday night at 06:00 Tuesday and starts again 14:00: 8 hours.
    const roster = { ...goodRoster(), "tue-l": ["ana"] };
    const report = checkRules(tinyProblem(), roster);
    expect(failing(report)).toEqual(["rest"]);
    expect(report.results.find((r) => r.id === "rest")?.problems[0]).toContain("only 8 hours");
  });

  it("finds two shifts at the same time", () => {
    const problem = tinyProblem();
    problem.shifts.push({ id: "mon-mid", name: "Middle", day: 0, start: "10:00", end: "18:00", required: 1 });
    problem.rules.oneShiftPerDay = false;
    problem.rules.maxHoursPerDay = null;
    const roster = { ...goodRoster(), "mon-mid": ["ben"] };
    expect(failing(checkRules(problem, roster))).toEqual(["overlap"]);
  });

  it("finds two shifts on one day", () => {
    const problem = tinyProblem();
    problem.rules.minRestHours = 0;
    problem.rules.maxHoursPerDay = null;
    const roster = { ...goodRoster(), "mon-l": ["ben"], "tue-l": ["ben"], "tue-e": ["cem"] };
    expect(failing(checkRules(problem, roster))).toEqual(["onePerDay"]);
  });

  it("finds too many hours in the week", () => {
    const problem = tinyProblem();
    problem.people[1].maxHoursPerWeek = 10;
    expect(failing(checkRules(problem, goodRoster()))).toEqual(["maxHoursWeek"]);
  });

  it("finds too many hours on one day", () => {
    const problem = tinyProblem();
    problem.rules.minRestHours = 0;
    problem.rules.oneShiftPerDay = false;
    const roster = { ...goodRoster(), "mon-l": ["ben"] };
    expect(failing(checkRules(problem, roster))).toEqual(["maxHoursDay"]);
  });

  it("finds too many days in a row", () => {
    const problem = tinyProblem();
    problem.rules.maxDaysInRow = 1;
    expect(failing(checkRules(problem, goodRoster()))).toEqual(["daysInRow"]);
  });

  it("finds too few days off", () => {
    const problem = tinyProblem();
    problem.rules.minDaysOff = 6;
    const report = checkRules(problem, goodRoster());
    expect(failing(report)).toEqual(["daysOff"]);
    // Ben and Cem work two days each, Ana works one.
    expect(report.results.find((r) => r.id === "daysOff")?.problems).toHaveLength(2);
  });

  it("finds unknown people and people listed twice", () => {
    const roster = { ...goodRoster(), "tue-l": ["cem", "cem"], "mon-e": ["zoe"] };
    expect(failing(checkRules(tinyProblem(), roster))).toContain("known");
  });

  it("skips rules that are switched off", () => {
    const problem = tinyProblem();
    problem.rules.maxDaysInRow = null;
    problem.rules.minDaysOff = null;
    const report = checkRules(problem, goodRoster());
    const inRow = report.results.find((r) => r.id === "daysInRow");
    expect(inRow?.active).toBe(false);
    expect(inRow?.checks).toBe(0);
  });
});
