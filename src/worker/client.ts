// Small helper for the page: send a problem to the worker, get a solution back.

import type { Problem, Solution } from "../model/types";
import type { FromWorker, ToWorker } from "./messages";

export type Stage = "loading" | "strict" | "relaxed";

export class SolverClient {
  private worker: Worker | null = null;
  private nextId = 1;

  private getWorker(): Worker {
    this.worker ??= new Worker(new URL("./solve.worker.ts", import.meta.url), { type: "module" });
    return this.worker;
  }

  solve(problem: Problem, timeLimitSeconds: number, onStage?: (stage: Stage) => void): Promise<Solution> {
    const worker = this.getWorker();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const onMessage = (event: MessageEvent<FromWorker>) => {
        const msg = event.data;
        if (msg.id !== id) return;
        if (msg.type === "stage") {
          onStage?.(msg.stage);
          return;
        }
        worker.removeEventListener("message", onMessage);
        worker.removeEventListener("error", onError);
        if (msg.type === "result") resolve(msg.solution);
        else reject(new Error(msg.message));
      };
      const onError = (event: ErrorEvent) => {
        worker.removeEventListener("message", onMessage);
        worker.removeEventListener("error", onError);
        // The worker is broken, so start a fresh one next time.
        this.worker?.terminate();
        this.worker = null;
        reject(new Error(event.message || "The solver could not start."));
      };
      worker.addEventListener("message", onMessage);
      worker.addEventListener("error", onError);
      const message: ToWorker = { type: "solve", id, problem, timeLimitSeconds };
      worker.postMessage(message);
    });
  }
}
