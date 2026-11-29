import loadHighs from "highs";
import { beforeAll, describe, expect, it } from "vitest";
import { checkRules } from "../src/model/checkRules";
import { greedyRoster } from "../src/model/greedy";
import { compare, measure } from "../src/model/metrics";
import { solveProblem, type HighsLike } from "../src/model/solve";
import type { Problem } from "../src/model/types";
import { PRESETS } from "../src/presets";

let highs: HighsLike;
beforeAll(async () => {
  highs = (await loadHighs()) as unknown as HighsLike;
});

describe("greedy", () => {
  it("never breaks a hard rule (only empty places are allowed)", () => {
    for (const preset of PRESETS) {
      const roster = greedyRoster(preset.problem);
      const broken = checkRules(preset.problem, roster).results.filter((r) => !r.ok).map((r) => r.id);
      expect(broken.filter((id) => id !== "demand"), preset.id).toEqual([]);
      expect(measure(preset.problem, roster).ruleBreaks).toBe(0);
    }
  });

  it("gives the same roster every time", () => {
    expect(greedyRoster(PRESETS[1].problem)).toEqual(greedyRoster(PRESETS[1].problem));
  });

  it("takes the hardest shift first", () => {
    // Only Ana can do the night. If the day shift were filled first, Ana
    // (listed first) would take it and the night would stay empty.
    const problem: Problem = {
      title: "order",
      people: [
        { id: "ana", name: "Ana", skills: ["night"], maxHoursPerWeek: 8, unavailableDays: [] },
        { id: "ben", name: "Ben", skills: [], maxHoursPerWeek: 8, unavailableDays: [] },
      ],
      shifts: [
        { id: "day", name: "Day", day: 0, start: "08:00", end: "16:00", required: 1 },
        { id: "night", name: "Night", day: 0, start: "22:00", end: "06:00", required: 1, skill: "night" },
      ],
      rules: { maxHoursPerDay: null, minRestHours: 0, maxDaysInRow: null, oneShiftPerDay: false, minDaysOff: null, fairnessWeight: 0 },
    };
    expect(greedyRoster(problem)).toEqual({ day: ["ben"], night: ["ana"] });
  });

  it("is compared with the optimizer on the same measures", () => {
    for (const preset of PRESETS) {
      const solution = solveProblem(highs, preset.problem);
      const greedy = greedyRoster(preset.problem);
      const c = compare(preset.problem, solution.roster, greedy);
      // The optimizer never leaves more places empty (stage 1 is proven).
      expect(c.optimizer.emptyPlaces).toBeLessThanOrEqual(c.greedy.emptyPlaces);
      const f = (n: number) => n.toFixed(1);
      console.log(
        `[compare] ${preset.id}: empty ${c.optimizer.emptyPlaces} vs ${c.greedy.emptyPlaces}, ` +
          `hour spread ${f(c.optimizer.hourSpread)} vs ${f(c.greedy.hourSpread)} points, ` +
          `night spread ${f(c.optimizer.nightSpread)} vs ${f(c.greedy.nightSpread)}, ` +
          `weekend spread ${f(c.optimizer.weekendSpread)} vs ${f(c.greedy.weekendSpread)}, ` +
          `fairness cost ${f(c.optimizer.fairnessCost)} vs ${f(c.greedy.fairnessCost)}, overall ${c.overall}`,
      );
    }
  });
});
