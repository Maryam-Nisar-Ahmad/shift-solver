import loadHighs from "highs";
import { beforeAll, describe, expect, it } from "vitest";
import { checkRules } from "../src/model/checkRules";
import { generateProblem, randomTestProblems } from "../src/model/generate";
import { greedyRoster } from "../src/model/greedy";
import { measure } from "../src/model/metrics";
import { MIP_GAP, solveProblem, type HighsLike } from "../src/model/solve";
import { unfilledPlaces } from "../src/model/stats";

let highs: HighsLike;
beforeAll(async () => {
  highs = (await loadHighs()) as unknown as HighsLike;
});

// The full measurement with the real 20 second limit is `npm run bench`.
// Here each stage gets 3 seconds so the test run stays short. The checks are
// about correctness, and they must hold for any time limit.
const TEST_LIMIT_SECONDS = 3;

describe("random problems", () => {
  it("are the same for the same seed", () => {
    expect(generateProblem(7, { people: 10 })).toEqual(generateProblem(7, { people: 10 }));
    expect(generateProblem(7, { people: 10 })).not.toEqual(generateProblem(8, { people: 10 }));
  });

  const problems = randomTestProblems();
  it("has 30 problems of different sizes", () => {
    expect(problems).toHaveLength(30);
    expect(new Set(problems.map((p) => p.people.length)).size).toBeGreaterThanOrEqual(5);
  });

  problems.forEach((problem, i) => {
    it(`seed ${i + 1} (${problem.people.length} people): plan passes the checker and never loses on empty places`, async () => {
      // Let the test runner handle its messages before the long solve.
      await new Promise((resolve) => setTimeout(resolve, 0));
      const solution = solveProblem(highs, problem, { timeLimitSeconds: TEST_LIMIT_SECONDS });
      expect(solution.quality).not.toBe("failed");
      const broken = checkRules(problem, solution.roster).results.filter((r) => !r.ok && r.id !== "demand");
      expect(broken.map((r) => r.problems)).toEqual([]);
      expect(unfilledPlaces(problem, solution.roster)).toBe(solution.emptyPlaces);
      if (solution.quality === "within-gap") expect(solution.gap!).toBeLessThanOrEqual(MIP_GAP + 1e-9);
      const greedy = measure(problem, greedyRoster(problem));
      expect(greedy.ruleBreaks).toBe(0);
      if (solution.emptyProven) expect(solution.emptyPlaces).toBeLessThanOrEqual(greedy.emptyPlaces);
    });
  });
});
