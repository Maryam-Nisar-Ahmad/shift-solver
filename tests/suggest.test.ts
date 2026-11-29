import loadHighs from "highs";
import { beforeAll, describe, expect, it } from "vitest";
import { checkRules } from "../src/model/checkRules";
import { explainShortages } from "../src/model/explain";
import { solveAndExplain } from "../src/model/report";
import { minimumEmptyPlaces, type HighsLike } from "../src/model/solve";
import { applyChange, candidateChanges, verifyChanges } from "../src/model/suggest";
import type { Problem, Rules } from "../src/model/types";
import { wardShort } from "../src/presets/wardShort";

let highs: HighsLike;
beforeAll(async () => {
  highs = (await loadHighs()) as unknown as HighsLike;
});

const plainRules: Rules = {
  maxHoursPerDay: null,
  minRestHours: 11,
  maxDaysInRow: null,
  oneShiftPerDay: false,
  minDaysOff: null,
  fairnessWeight: 0,
};

/** Ana works a late shift, then an early shift the next morning. */
function lateThenEarly(lateStart: string, lateEnd: string): Problem {
  return {
    title: "rest",
    people: [{ id: "ana", name: "Ana", skills: [], maxHoursPerWeek: 40, unavailableDays: [] }],
    shifts: [
      { id: "a", name: "Late", day: 0, start: lateStart, end: lateEnd, required: 1 },
      { id: "b", name: "Early", day: 1, start: "06:00", end: "14:00", required: 1 },
    ],
    rules: plainRules,
  };
}

describe("suggestions", () => {
  it("explains the short ward and only keeps changes that really help", () => {
    const report = solveAndExplain(highs, wardShort.problem);
    const { solution } = report;
    expect(solution.emptyProven).toBe(true);
    expect(solution.emptyPlaces).toBeGreaterThan(0);
    // The explanations add up to the empty places.
    expect(report.explanations.reduce((t, e) => t + e.missing, 0)).toBe(solution.emptyPlaces);
    expect(report.ideasChecked).toBeGreaterThan(0);
    expect(report.suggestions.length).toBeGreaterThan(0);
    for (const s of report.suggestions) {
      // Solve again here, on its own: the change really gives that number.
      const again = minimumEmptyPlaces(highs, applyChange(wardShort.problem, s.change));
      expect(again.proven).toBe(true);
      expect(again.empty).toBe(s.emptyAfter);
      expect(s.emptyAfter).toBeLessThan(solution.emptyPlaces);
    }
    console.log(`[suggest] ward-short: empty=${solution.emptyPlaces} ideas=${report.ideasChecked}`);
    for (const e of report.explanations) console.log(`[suggest]   ${e.sentences.join(" ")}`);
    for (const s of report.suggestions) {
      console.log(`[suggest]   ${s.label}: ${s.emptyBefore} to ${s.emptyAfter} empty places`);
    }
  });

  it("drops an idea that does not help", () => {
    // The Tuesday 06:00 shift starts only 8 hours after Monday 22:00. Lowering
    // rest from 11 to 10 hours is an idea, but it does not help, so it must
    // not be suggested.
    const problem = lateThenEarly("14:00", "22:00");
    const report = solveAndExplain(highs, problem);
    expect(report.solution.emptyPlaces).toBe(1);
    const ideas = candidateChanges(problem, explainShortages(problem, report.solution.roster));
    expect(ideas).toEqual([{ kind: "minRest", value: 10 }]);
    expect(verifyChanges(highs, problem, 1, ideas)).toEqual([]);
    expect(report.suggestions).toEqual([]);
    const broken = checkRules(problem, report.solution.roster).results.filter((r) => !r.ok);
    expect(broken.map((r) => r.id)).toEqual(["demand"]);
  });

  it("suggests a change that does help, with the right number", () => {
    // Now the gap is 10 hours: lowering rest to 10 hours fills the place.
    const problem = lateThenEarly("12:00", "20:00");
    const report = solveAndExplain(highs, problem);
    expect(report.suggestions.map((s) => [s.label, s.emptyAfter])).toEqual([
      ["Lower the minimum rest from 11 to 10 hours", 0],
    ]);
  });
});
