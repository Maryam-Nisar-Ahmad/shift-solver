// Small helper for the page: send a problem to the worker, get a solution back.
// `cancel()` stops the worker at once. A fresh worker starts on the next solve.

import type { ReportStage, SolveReport } from "../model/report";
import type { Problem } from "../model/types";
import type { FromWorker, ToWorker } from "./messages";

export type Stage = "loading" | ReportStage;

export class CancelledError extends Error {
  constructor() {
    super("Solving was cancelled.");
    this.name = "CancelledError";
  }
}

export class SolverClient {
  private worker: Worker | null = null;
  private nextId = 1;
  private pending: { reject: (error: Error) => void; cleanup: () => void } | null = null;

  private getWorker(): Worker {
    this.worker ??= new Worker(new URL("./solve.worker.ts", import.meta.url), { type: "module" });
    return this.worker;
  }

  get busy(): boolean {
    return this.pending !== null;
  }

  /** Stops the running solve. Its promise rejects with CancelledError. */
  cancel(): void {
    this.worker?.terminate();
    this.worker = null;
    const pending = this.pending;
    this.pending = null;
    if (pending) {
      pending.cleanup();
      pending.reject(new CancelledError());
    }
  }

  solve(problem: Problem, timeLimitSeconds: number, onStage?: (stage: Stage) => void): Promise<SolveReport> {
    if (this.pending) this.cancel();
    const worker = this.getWorker();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        worker.removeEventListener("message", onMessage);
        worker.removeEventListener("error", onError);
      };
      const onMessage = (event: MessageEvent<FromWorker>) => {
        const msg = event.data;
        if (msg.id !== id) return;
        if (msg.type === "stage") {
          onStage?.(msg.stage);
          return;
        }
        cleanup();
        this.pending = null;
        if (msg.type === "result") resolve(msg.report);
        else reject(new Error(msg.message));
      };
      const onError = (event: ErrorEvent) => {
        cleanup();
        this.pending = null;
        // The worker is broken, so start a fresh one next time.
        this.worker?.terminate();
        this.worker = null;
        reject(new Error(event.message || "The solver could not start."));
      };
      worker.addEventListener("message", onMessage);
      worker.addEventListener("error", onError);
      this.pending = { reject, cleanup };
      const message: ToWorker = { type: "solve", id, problem, timeLimitSeconds };
      worker.postMessage(message);
    });
  }
}
