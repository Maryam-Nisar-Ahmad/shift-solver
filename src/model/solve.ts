// The full solve flow, shared by the Web Worker and the tests:
// 1. Solve the normal model where every shift must be full.
// 2. If that is impossible, solve the relaxed model that may leave places
//    empty, and report which places stay empty.

import { buildLpModel, type BuildOptions } from "./buildLp";
import { parseSolution, type ColumnValues } from "./parseSolution";
import type { Problem, Solution } from "./types";

/** The small part of the HiGHS interface this project uses. */
export interface HighsLike {
  solve(
    lp: string,
    options: Record<string, string | number | boolean>,
  ): { Status: string; ObjectiveValue: number; Columns: ColumnValues };
}

export interface SolveOptions {
  /** Stop the solver after this many seconds and keep the best plan so far. */
  timeLimitSeconds?: number;
  parts?: BuildOptions["parts"];
  /** Called when a solve step starts, so the page can show progress. */
  onStage?: (stage: "strict" | "relaxed") => void;
}

export const DEFAULT_TIME_LIMIT_SECONDS = 20;

function hasValues(columns: ColumnValues): boolean {
  for (const c of Object.values(columns)) {
    if (typeof c?.Primal === "number") return true;
  }
  return false;
}

export function solveProblem(highs: HighsLike, problem: Problem, options: SolveOptions = {}): Solution {
  const limit = options.timeLimitSeconds ?? DEFAULT_TIME_LIMIT_SECONDS;
  const started = performance.now();
  const elapsed = () => (performance.now() - started) / 1000;

  const run = (relaxed: boolean) => {
    options.onStage?.(relaxed ? "relaxed" : "strict");
    const model = buildLpModel(problem, { relaxed, parts: options.parts });
    const result = highs.solve(model.lp, {
      output_flag: false,
      time_limit: Math.max(1, limit - elapsed()),
      mip_rel_gap: 1e-6,
    });
    return { model, result };
  };

  const strict = run(false);
  const status = strict.result.Status;
  if (status === "Optimal" || (status === "Time limit reached" && hasValues(strict.result.Columns))) {
    const parsed = parseSolution(problem, strict.model.eligible, strict.result.Columns);
    return {
      status: status === "Optimal" ? "optimal" : "time-limit",
      roster: parsed.roster,
      shortages: {},
      objective: strict.result.ObjectiveValue,
      solveMs: elapsed() * 1000,
    };
  }

  // "Time limit reached" without any plan also lands here: then the relaxed
  // model is tried with the time that is left.
  const relaxed = run(true);
  const rStatus = relaxed.result.Status;
  if (rStatus === "Optimal" || (rStatus === "Time limit reached" && hasValues(relaxed.result.Columns))) {
    const parsed = parseSolution(problem, relaxed.model.eligible, relaxed.result.Columns);
    return {
      status: "relaxed",
      roster: parsed.roster,
      shortages: parsed.shortages,
      objective: relaxed.result.ObjectiveValue,
      solveMs: elapsed() * 1000,
    };
  }

  const empty: Solution["roster"] = {};
  for (const s of problem.shifts) empty[s.id] = [];
  return { status: "failed", roster: empty, shortages: {}, objective: null, solveMs: elapsed() * 1000 };
}
