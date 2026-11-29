// The full solve flow, shared by the Web Worker and the tests.
//
// Stage 1: find the smallest possible number of empty places (0 if every
//          shift can be filled). This stage is solved to proven optimality.
// Stage 2: keep exactly that number of empty places, and make the plan as
//          fair as possible (plus wishes and overtime). This stage may stop
//          when it is proven within MIP_GAP of the best possible plan, or at
//          the time limit. Because the number of empty places is fixed, the
//          gap can never cost an extra empty place.

import { buildLpModel, type BuildOptions } from "./buildLp";
import { parseSolution } from "./parseSolution";
import type { Problem, Quality, Solution } from "./types";

/** The small part of the HiGHS persistent model interface this project uses. */
export interface HighsModelLike {
  options: { set(values: Record<string, string | number | boolean>): unknown };
  info: { get(name: string): unknown };
  run(): unknown;
  getModelStatus(): number;
  getSolution(): { colValue: ArrayLike<number> };
  getColName(index: number): string;
  getColByName(name: string): number;
  getObjectiveValue(): number;
  setSolution(solution: { indices: number[]; values: number[] }): unknown;
  dispose(): void;
}

export interface HighsLike {
  createModel(input: { format: "lp"; data: string }): HighsModelLike;
}

export interface SolveOptions {
  /** Time limit in seconds for each stage. */
  timeLimitSeconds?: number;
  /** Relative gap at which stage 2 may stop, 0.05 means 5 percent. */
  mipGap?: number;
  parts?: BuildOptions["parts"];
  /** Called when a stage starts, so the page can show progress. */
  onStage?: (stage: "empty" | "fairness") => void;
}

export const DEFAULT_TIME_LIMIT_SECONDS = 20;
export const MIP_GAP = 0.05;

// HiGHS model status code for "optimal" (highs.constants.modelStatus.optimal).
const STATUS_OPTIMAL = 7;
// HiGHS primal solution status "feasible".
const SOLUTION_FEASIBLE = 2;

interface RunResult {
  status: number;
  feasible: boolean;
  values: Map<string, number>;
  gap: number | null;
  objective: number;
  ms: number;
}

function runLp(
  highs: HighsLike,
  lp: string,
  options: Record<string, string | number | boolean>,
  start?: Map<string, number>,
): RunResult {
  const started = performance.now();
  const model = highs.createModel({ format: "lp", data: lp });
  try {
    model.options.set({ output_flag: false, ...options });
    if (start) {
      // Give the solver a plan to start from, for the names that exist here.
      const indices: number[] = [];
      const values: number[] = [];
      for (const [name, v] of start) {
        let index: number;
        try {
          index = model.getColByName(name);
        } catch {
          continue; // this variable is not in the stage 2 model
        }
        indices.push(index);
        values.push(Math.round(v));
      }
      if (indices.length) model.setSolution({ indices, values });
    }
    model.run();
    const status = model.getModelStatus();
    const feasible = Number(model.info.get("primal_solution_status")) === SOLUTION_FEASIBLE;
    const values = new Map<string, number>();
    if (feasible) {
      const colValue = model.getSolution().colValue;
      for (let i = 0; i < colValue.length; i++) values.set(model.getColName(i), colValue[i]);
    }
    const rawGap = Number(model.info.get("mip_gap"));
    return {
      status,
      feasible,
      values,
      gap: Number.isFinite(rawGap) ? Math.max(0, rawGap) : null,
      objective: feasible ? model.getObjectiveValue() : NaN,
      ms: performance.now() - started,
    };
  } finally {
    model.dispose();
  }
}

/** Stage 1: fewest empty places, solved exactly. */
function stageOne(highs: HighsLike, problem: Problem, limit: number, parts?: BuildOptions["parts"]) {
  const model = buildLpModel(problem, { mode: "minEmpty", parts });
  // The count is a whole number, so an absolute gap below 1 means "proven".
  const result = runLp(highs, model.lp, { time_limit: limit, mip_rel_gap: 0, mip_abs_gap: 0.5 });
  return { model, result };
}

/** Only stage 1: the smallest possible number of empty places, and whether that is proven. */
export function minimumEmptyPlaces(
  highs: HighsLike,
  problem: Problem,
  timeLimitSeconds = DEFAULT_TIME_LIMIT_SECONDS,
): { empty: number | null; proven: boolean } {
  const { result } = stageOne(highs, problem, timeLimitSeconds);
  if (!result.feasible) return { empty: null, proven: false };
  return { empty: Math.round(result.objective), proven: result.status === STATUS_OPTIMAL };
}

export function solveProblem(highs: HighsLike, problem: Problem, options: SolveOptions = {}): Solution {
  const limit = options.timeLimitSeconds ?? DEFAULT_TIME_LIMIT_SECONDS;
  const mipGap = options.mipGap ?? MIP_GAP;
  const started = performance.now();

  options.onStage?.("empty");
  const { model: m1, result: r1 } = stageOne(highs, problem, limit, options.parts);
  if (!r1.feasible) {
    const roster: Solution["roster"] = {};
    for (const s of problem.shifts) roster[s.id] = [];
    return {
      quality: "failed",
      gap: null,
      emptyPlaces: 0,
      emptyProven: false,
      roster,
      shortages: {},
      objective: null,
      solveMs: performance.now() - started,
      stage1Ms: r1.ms,
      stage2Ms: 0,
    };
  }
  const emptyPlaces = Math.round(r1.objective);
  const emptyProven = r1.status === STATUS_OPTIMAL;

  // Stage 2: exactly the same number of empty places, best fairness.
  options.onStage?.("fairness");
  const m2 = buildLpModel(problem, { mode: "full", fixedEmpty: emptyPlaces, parts: options.parts });
  const r2 = runLp(highs, m2.lp, { time_limit: limit, mip_rel_gap: mipGap }, r1.values);

  let quality: Quality;
  if (!r2.feasible || r2.status !== STATUS_OPTIMAL) quality = "time-limit";
  else quality = (r2.gap ?? 0) <= 1e-6 ? "optimal" : "within-gap";

  // If stage 2 found nothing in time, keep the stage 1 plan: it meets all rules.
  const chosen = r2.feasible ? r2 : r1;
  const eligible = r2.feasible ? m2.eligible : m1.eligible;
  const parsed = parseSolution(problem, eligible, (name) => chosen.values.get(name) ?? 0);
  return {
    quality,
    gap: r2.feasible ? r2.gap : null,
    emptyPlaces,
    emptyProven,
    roster: parsed.roster,
    shortages: parsed.shortages,
    objective: r2.feasible ? r2.objective : null,
    solveMs: performance.now() - started,
    stage1Ms: r1.ms,
    stage2Ms: r2.ms,
  };
}
