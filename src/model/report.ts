// One call for the worker: solve, explain empty places, and check suggestions.

import { explainShortages, type ShortageExplanation } from "./explain";
import { solveProblem, type HighsLike } from "./solve";
import { candidateChanges, verifyChanges, type Suggestion } from "./suggest";
import type { Problem, Solution } from "./types";

export type ReportStage = "empty" | "fairness" | "suggest";

export interface SolveReport {
  solution: Solution;
  explanations: ShortageExplanation[];
  suggestions: Suggestion[];
  /** How many ideas were checked by solving again. */
  ideasChecked: number;
}

export function solveAndExplain(
  highs: HighsLike,
  problem: Problem,
  options: { timeLimitSeconds?: number; onStage?: (stage: ReportStage) => void } = {},
): SolveReport {
  const solution = solveProblem(highs, problem, {
    timeLimitSeconds: options.timeLimitSeconds,
    onStage: options.onStage,
  });
  if (solution.quality === "failed" || solution.emptyPlaces === 0) {
    return { solution, explanations: [], suggestions: [], ideasChecked: 0 };
  }
  const explanations = explainShortages(problem, solution.roster);
  options.onStage?.("suggest");
  const ideas = candidateChanges(problem, explanations);
  const suggestions = verifyChanges(highs, problem, solution.emptyPlaces, ideas);
  return { solution, explanations, suggestions, ideasChecked: ideas.length };
}
