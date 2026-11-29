import { describe, expect, it } from "vitest";
import { validateProblem } from "../src/model/validate";
import type { Problem } from "../src/model/types";
import { PRESETS } from "../src/presets";
import { cafe } from "../src/presets/cafe";

function copy(): Problem {
  return structuredClone(cafe.problem);
}

describe("validateProblem", () => {
  it("accepts every preset", () => {
    for (const p of PRESETS) expect(validateProblem(p.problem), p.id).toEqual([]);
  });
  it("finds negative hours", () => {
    const p = copy();
    p.people[0].maxHoursPerWeek = -5;
    expect(validateProblem(p)).toEqual(["Lena: weekly hours must be 0 or more."]);
  });
  it("finds empty and double names", () => {
    const p = copy();
    p.people[0].name = " ";
    p.people[2].name = "tom";
    expect(validateProblem(p)).toEqual(["Person 1: the name is empty.", 'Person 3: the name "tom" is used twice.']);
  });
  it("finds no shifts and no people", () => {
    const p = copy();
    p.shifts = [];
    p.people = [];
    expect(validateProblem(p)).toEqual(["Add at least one person.", "Add at least one shift."]);
  });
  it("finds bad times and bad headcount", () => {
    const p = copy();
    p.shifts[0].start = "7am";
    p.shifts[1].required = 0;
    expect(validateProblem(p)).toEqual([
      'Monday Bar morning: start time "7am" is not like 08:30.',
      "Tuesday Bar morning: people needed must be a whole number, 1 or more.",
    ]);
  });
  it("finds a target above the maximum and bad rules", () => {
    const p = copy();
    p.people[1].targetHours = 35;
    p.rules.minRestHours = -1;
    p.rules.fairnessWeight = 12;
    expect(validateProblem(p)).toEqual([
      "Tom: target hours can not be above the weekly maximum.",
      "Minimum rest must be 0 or more.",
      "Fairness must be between 0 and 10.",
    ]);
  });
});
