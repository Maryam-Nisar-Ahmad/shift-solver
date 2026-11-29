import loadHighs from "highs";
import { beforeAll, describe, expect, it } from "vitest";
import { checkRules } from "../src/model/checkRules";
import { solveProblem, type HighsLike } from "../src/model/solve";
import { PRESETS } from "../src/presets";
import { expectProven } from "./helpers";

let highs: HighsLike;
beforeAll(async () => {
  highs = (await loadHighs()) as unknown as HighsLike;
});

describe("presets", () => {
  it("has the three team sizes from the plan", () => {
    expect(PRESETS.map((p) => p.problem.people.length)).toEqual([6, 12, 20]);
  });

  it("uses unique ids", () => {
    for (const preset of PRESETS) {
      const ids = [...preset.problem.people.map((p) => p.id), ...preset.problem.shifts.map((s) => s.id)];
      expect(new Set(ids).size, preset.id).toBe(ids.length);
    }
  });

  for (const preset of PRESETS) {
    it(`${preset.id}: the solver plan passes every rule of the checker`, () => {
      const solution = solveProblem(highs, preset.problem);
      expectProven(solution);
      expect(solution.emptyPlaces).toBe(0);
      const report = checkRules(preset.problem, solution.roster);
      expect(report.results.filter((r) => !r.ok).map((r) => r.problems)).toEqual([]);
      expect(report.ok).toBe(true);
      console.log(
        `[preset] ${preset.id}: people=${preset.problem.people.length} shifts=${preset.problem.shifts.length} ` +
          `checks=${report.totalChecks} quality=${solution.quality} gap=${((solution.gap ?? 0) * 100).toFixed(2)}% ` +
          `solveMs=${Math.round(solution.solveMs)} (stage1 ${Math.round(solution.stage1Ms)}, stage2 ${Math.round(solution.stage2Ms)})`,
      );
    });
  }
});
