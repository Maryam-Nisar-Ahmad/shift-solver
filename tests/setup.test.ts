import { describe, expect, it } from "vitest";
import loadHighs from "highs";

describe("setup", () => {
  it("loads the solver and solves a tiny model", async () => {
    const highs = await loadHighs();
    const result = highs.solve(
      "Maximize\n obj: x + y\nSubject To\n c1: x + 2 y <= 4\n c2: 3 x + y <= 6\nBounds\n x >= 0\n y >= 0\nEnd",
      { output_flag: false },
    );
    expect(result.Status).toBe("Optimal");
    expect(result.ObjectiveValue).toBeCloseTo(2.8, 6);
  });
});
