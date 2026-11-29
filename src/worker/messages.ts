import type { ReportStage, SolveReport } from "../model/report";
import type { Problem } from "../model/types";

export type ToWorker = { type: "solve"; id: number; problem: Problem; timeLimitSeconds: number };

export type FromWorker =
  | { type: "stage"; id: number; stage: "loading" | ReportStage }
  | { type: "result"; id: number; report: SolveReport }
  | { type: "error"; id: number; message: string };
