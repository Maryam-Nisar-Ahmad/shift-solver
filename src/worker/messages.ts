import type { Problem, Solution } from "../model/types";

export type ToWorker = { type: "solve"; id: number; problem: Problem; timeLimitSeconds: number };

export type FromWorker =
  | { type: "stage"; id: number; stage: "loading" | "strict" | "relaxed" }
  | { type: "result"; id: number; solution: Solution }
  | { type: "error"; id: number; message: string };
