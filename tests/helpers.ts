import { expect } from "vitest";
import { MIP_GAP } from "../src/model/solve";
import type { Solution } from "../src/model/types";

/**
 * The plan must be trustworthy: the empty places are proven minimal, and the
 * fairness part is optimal, or proven within the 5 percent gap. The gap the
 * solver reports is checked, not just the status word.
 */
export function expectProven(solution: Solution): void {
  expect(solution.emptyProven).toBe(true);
  expect(["optimal", "within-gap"]).toContain(solution.quality);
  expect(solution.gap).not.toBeNull();
  if (solution.quality === "optimal") expect(solution.gap!).toBeLessThanOrEqual(1e-6);
  expect(solution.gap!).toBeLessThanOrEqual(MIP_GAP + 1e-9);
}
