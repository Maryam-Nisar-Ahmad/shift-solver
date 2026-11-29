// Interim page: solve each example and show the rule check.
// The full page is built in a later step.
import { checkRules } from "./model/checkRules";
import { PRESETS } from "./presets";
import { SolverClient } from "./worker/client";

const app = document.querySelector<HTMLDivElement>("#app")!;
app.innerHTML =
  `<h1>Shift Solver</h1>` +
  PRESETS.map((p) => `<button id="solve-${p.id}">Solve ${p.title}</button>`).join(" ") +
  `<p id="out">Press Solve.</p>`;
const out = app.querySelector<HTMLParagraphElement>("#out")!;
const client = new SolverClient();

for (const preset of PRESETS) {
  app.querySelector(`#solve-${preset.id}`)!.addEventListener("click", async () => {
    out.textContent = "Solving.";
    const started = performance.now();
    const { solution, suggestions } = await client.solve(preset.problem, 20, (stage) => (out.textContent = `Step: ${stage}`));
    const wallMs = performance.now() - started;
    const report = checkRules(preset.problem, solution.roster);
    out.textContent =
      `done ${preset.id} quality=${solution.quality} gap=${solution.gap} empty=${solution.emptyPlaces} ` +
      `solveMs=${Math.round(solution.solveMs)} wallMs=${Math.round(wallMs)} rulesOk=${report.ok} checks=${report.totalChecks} suggestions=${suggestions.length}`;
  });
}
