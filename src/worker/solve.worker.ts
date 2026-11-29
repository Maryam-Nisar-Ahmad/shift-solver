// Runs the solver in a Web Worker, so the page stays responsive while it works.

import loadHighs from "highs";
// Vite copies the solver's .wasm file into the build and gives its real URL,
// including the /shift-solver/ path of the live page.
import wasmUrl from "highs/runtime?url";
import { solveAndExplain } from "../model/report";
import type { HighsLike } from "../model/solve";
import type { FromWorker, ToWorker } from "./messages";

let highsPromise: Promise<HighsLike> | null = null;

function getHighs(): Promise<HighsLike> {
  highsPromise ??= loadHighs({ locateFile: () => wasmUrl }) as unknown as Promise<HighsLike>;
  return highsPromise;
}

const post = (message: FromWorker) => self.postMessage(message);

self.onmessage = async (event: MessageEvent<ToWorker>) => {
  const { id, problem, timeLimitSeconds } = event.data;
  try {
    post({ type: "stage", id, stage: "loading" });
    const highs = await getHighs();
    const report = solveAndExplain(highs, problem, {
      timeLimitSeconds,
      onStage: (stage) => post({ type: "stage", id, stage }),
    });
    post({ type: "result", id, report });
  } catch (error) {
    // A failed solver load must not stay cached, so the next try loads again.
    highsPromise = null;
    post({ type: "error", id, message: error instanceof Error ? error.message : String(error) });
  }
};
