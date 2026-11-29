// Interim page: solve the cafe example and show the rule check.
// The full page is built in a later step.
import { checkRules } from "./model/checkRules";
import { cafe } from "./presets/cafe";
import { SolverClient } from "./worker/client";

const app = document.querySelector<HTMLDivElement>("#app")!;
app.innerHTML = `<h1>Shift Solver</h1><button id="solve">Solve</button><p id="out">Press Solve.</p>`;
const out = app.querySelector<HTMLParagraphElement>("#out")!;
const client = new SolverClient();

app.querySelector("#solve")!.addEventListener("click", async () => {
  out.textContent = "Solving.";
  const solution = await client.solve(cafe.problem, 20, (stage) => (out.textContent = `Step: ${stage}`));
  const report = checkRules(cafe.problem, solution.roster);
  out.textContent = `status=${solution.status} ms=${Math.round(solution.solveMs)} rulesOk=${report.ok} checks=${report.totalChecks}`;
});
