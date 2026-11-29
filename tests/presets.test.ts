import loadHighs from "highs";
import { beforeAll, describe, expect, it } from "vitest";
import { checkRules } from "../src/model/checkRules";
import { solveProblem, type HighsLike } from "../src/model/solve";
import { unfilledPlaces } from "../src/model/stats";
import { PRESETS } from "../src/presets";
import { expectProven } from "./helpers";

let highs: HighsLike;
beforeAll(async () => {
  highs = (await loadHighs()) as unknown as HighsLike;
});

describe("presets", () => {
  it("has the three team sizes from the plan", () => {
    expect(PRESETS.map((p) => p.problem.people.length)).toEqual([6, 12, 12, 20]);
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
      const report = checkRules(preset.problem, solution.roster);
      if (preset.id === "ward-short") {
        // Made to be short of night nurses: some places stay empty, every
        // other rule still holds, and the count on the roster matches.
        expect(solution.emptyPlaces).toBeGreaterThan(0);
        expect(report.results.filter((r) => !r.ok).map((r) => r.id)).toEqual(["demand"]);
        expect(unfilledPlaces(preset.problem, solution.roster)).toBe(solution.emptyPlaces);
      } else {
        expect(solution.emptyPlaces).toBe(0);
        expect(report.results.filter((r) => !r.ok).map((r) => r.problems)).toEqual([]);
        expect(report.ok).toBe(true);
      }
      console.log(
        `[preset] ${preset.id}: people=${preset.problem.people.length} shifts=${preset.problem.shifts.length} ` +
          `checks=${report.totalChecks} empty=${solution.emptyPlaces} quality=${solution.quality} gap=${((solution.gap ?? 0) * 100).toFixed(2)}% ` +
          `solveMs=${Math.round(solution.solveMs)} (stage1 ${Math.round(solution.stage1Ms)}, stage2 ${Math.round(solution.stage2Ms)})`,
      );
    });
  }
});
