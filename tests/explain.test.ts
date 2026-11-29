import { describe, expect, it } from "vitest";
import { blockingRules, explainShortages, listNames } from "../src/model/explain";
import type { Problem, Roster } from "../src/model/types";

// Four nurses. Night shift on Tuesday needs 2 people with the night skill.
// Ana: night skill, works the night.  Ben: night skill, not available Tuesday.
// Cem: night skill, already at the weekly limit.  Dora: night skill, worked
// Tuesday late shift that ends 22:00, so she is on another shift that day.
// Emil: no night skill.
function ward(): Problem {
  return {
    title: "explain",
    people: [
      { id: "ana", name: "Ana", skills: ["night"], maxHoursPerWeek: 40, unavailableDays: [] },
      { id: "ben", name: "Ben", skills: ["night"], maxHoursPerWeek: 40, unavailableDays: [1] },
      { id: "cem", name: "Cem", skills: ["night"], maxHoursPerWeek: 8, unavailableDays: [] },
      { id: "dora", name: "Dora", skills: ["night"], maxHoursPerWeek: 40, unavailableDays: [] },
      { id: "emil", name: "Emil", skills: [], maxHoursPerWeek: 40, unavailableDays: [] },
    ],
    shifts: [
      { id: "mon-e", name: "Early", day: 0, start: "06:00", end: "14:00", required: 1 },
      { id: "tue-l", name: "Late", day: 1, start: "14:00", end: "22:00", required: 1 },
      { id: "tue-n", name: "Night", day: 1, start: "22:00", end: "06:00", required: 2, skill: "night" },
      { id: "wed-e", name: "Early", day: 2, start: "06:00", end: "14:00", required: 1 },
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

const roster: Roster = { "mon-e": ["cem"], "tue-l": ["dora"], "tue-n": ["ana"], "wed-e": ["emil"] };

describe("explainShortages", () => {
  it("counts skill, availability, people on the shift and blocking rules", () => {
    const [e] = explainShortages(ward(), roster);
    expect(e.shiftId).toBe("tue-n");
    expect(e.missing).toBe(1);
    expect(e.withSkill).toBe(4);
    expect(e.notAvailable).toEqual(["Ben"]);
    expect(e.onShift).toBe(1);
    expect(e.blocked).toEqual([
      { rule: "onePerDay", people: ["Dora"], personIds: ["dora"] },
      { rule: "maxHoursWeek", people: ["Cem"], personIds: ["cem"] },
    ]);
    expect(e.free).toEqual([]);
    expect(e.sentences).toEqual([
      "Tuesday Night (22:00 to 06:00) is short by 1 of 2 people.",
      'Only 4 people have the "night" skill.',
      "Ben is not available on Tuesday.",
      "1 person already works this shift.",
      "Dora already works another shift that day.",
      "Cem would go over their weekly hours.",
    ]);
  });

  it("names the rest rule when that is the only problem", () => {
    const problem = ward();
    problem.rules.oneShiftPerDay = false;
    problem.rules.maxHoursPerDay = null;
    // Dora ends at 22:00 and the night starts at 22:00: 0 hours of rest.
    expect(blockingRules(problem, roster, "dora", "tue-n")).toEqual(["rest"]);
    const [e] = explainShortages(problem, roster);
    expect(e.blocked.map((b) => b.rule)).toEqual(["maxHoursWeek", "rest"]);
    expect(e.sentences).toContain("Dora would get less than 11 hours of rest between two shifts.");
  });

  it("reports people who are still free (a plan that could be better)", () => {
    const problem = ward();
    problem.people[2].maxHoursPerWeek = 40; // Cem is no longer blocked
    const [e] = explainShortages(problem, roster);
    expect(e.free).toEqual(["Cem"]);
  });

  it("says nothing for a full roster", () => {
    const full: Roster = { ...roster, "tue-n": ["ana", "cem"] };
    const problem = ward();
    problem.people[2].maxHoursPerWeek = 40;
    expect(explainShortages(problem, full)).toEqual([]);
  });

  it("joins names in plain English", () => {
    expect(listNames(["Ana"])).toBe("Ana");
    expect(listNames(["Ana", "Ben"])).toBe("Ana and Ben");
    expect(listNames(["Ana", "Ben", "Cem"])).toBe("Ana, Ben and Cem");
  });
});
