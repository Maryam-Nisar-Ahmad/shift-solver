import "./styles.css";
import benchJson from "./data/benchmark.json";
import type { SolveReport } from "./model/report";
import { decodeProblem, encodeProblem, rosterCsv } from "./model/share";
import { DEFAULT_TIME_LIMIT_SECONDS, MIP_GAP } from "./model/solve";
import { applyChange, type Change } from "./model/suggest";
import type { Problem } from "./model/types";
import { validateProblem } from "./model/validate";
import { WEIGHTS } from "./model/weights";
import { PRESETS, type Preset } from "./presets";
import { renderBenchTables, renderCompareLive } from "./ui/compare";
import { byId, clear, fmt, h, reducedMotion } from "./ui/dom";
import { renderPeople, renderPresets, renderRules, renderShifts } from "./ui/editor";
import { keyFindings, type Bench } from "./ui/findings";
import { renderHero } from "./ui/hero";
import { renderResult } from "./ui/result";
import { CancelledError, SolverClient, type Stage } from "./worker/client";

const bench = benchJson as unknown as Bench;
const TIME_LIMIT = DEFAULT_TIME_LIMIT_SECONDS;

interface State {
  presetId: string | null;
  problem: Problem;
  report: SolveReport | null;
  /** The problem the shown roster was made for. */
  solvedProblem: Problem | null;
  solvedJson: string | null;
  lastWallMs: number;
  lastChecks: number | null;
}

const state: State = {
  presetId: PRESETS[0].id,
  problem: structuredClone(PRESETS[0].problem),
  report: null,
  solvedProblem: null,
  solvedJson: null,
  lastWallMs: 0,
  lastChecks: null,
};

const client = new SolverClient();

// ---------- stat cards ----------
function renderStats(): void {
  const box = byId("stats");
  clear(box);
  const p = state.problem;
  const places = p.shifts.reduce((t, s) => t + (Number.isFinite(s.required) ? s.required : 0), 0);
  // Live numbers only while they still belong to the inputs on screen.
  const fresh = state.report !== null && JSON.stringify(p) === state.solvedJson;
  const fromBench = !fresh ? bench.presets.find((b) => b.id === state.presetId && !hasEdits()) : undefined;
  const checks = fresh ? state.lastChecks : fromBench?.checks ?? null;
  const ms = fresh ? state.lastWallMs : fromBench?.solveMs ?? null;
  const card = (value: string, unit: string, name: string, id: string) =>
    h("div", { class: "stat", id }, h("div", { class: "value" }, value, unit ? h("span", { class: "unit" }, unit) : null), h("div", { class: "name" }, name));
  box.append(
    card(String(p.people.length), "", "people in the team", "stat-people"),
    card(String(p.shifts.length), "", `shifts, ${places} places to fill`, "stat-shifts"),
    card(checks === null ? "?" : String(checks), "", "rule checks passed", "stat-checks"),
    card(ms === null ? "?" : fmt(ms / 1000, 1), "s", "solve time", "stat-time"),
  );
  byId("stats-note").textContent = fresh
    ? "Rule checks and solve time: measured just now in your browser."
    : fromBench
      ? `Rule checks and solve time: from the test run on ${bench.measuredOn} (Node.js). Press Solve to run it in your browser.`
      : "Press Solve to see rule checks and solve time.";
}

/** True if the inputs differ from the loaded example. */
function hasEdits(): boolean {
  const preset = PRESETS.find((x) => x.id === state.presetId);
  return !preset || JSON.stringify(preset.problem) !== JSON.stringify(state.problem);
}

// ---------- editor ----------
function inputsChanged(): void {
  renderStats();
  const stale = document.getElementById("stale-note");
  if (state.report && JSON.stringify(state.problem) !== state.solvedJson) {
    if (!stale) {
      byId("result-body").prepend(h("p", { class: "stale", id: "stale-note" }, "The inputs changed since this roster was made. Press Solve to update it."));
    }
  } else stale?.remove();
  clearErrors();
}

function renderEditor(): void {
  renderPresets(byId("presets"), PRESETS, state.presetId, loadPreset);
  const preset = PRESETS.find((p) => p.id === state.presetId);
  byId("story").textContent = preset ? preset.story : "Your own team, loaded from a share link.";
  renderPeople(byId<HTMLTableElement>("people-table"), byId("people-summary"), state.problem, inputsChanged);
  renderShifts(byId<HTMLTableElement>("shifts-table"), byId("shifts-summary"), state.problem, inputsChanged);
  renderRules(byId("rules"), state.problem, inputsChanged);
}

function loadPreset(preset: Preset): void {
  if (client.busy) client.cancel();
  state.presetId = preset.id;
  state.problem = structuredClone(preset.problem);
  renderEditor();
  inputsChanged();
}

let nextId = 1;
byId("add-person").addEventListener("click", () => {
  while (state.problem.people.some((p) => p.id === `new-${nextId}`)) nextId++;
  state.problem.people.push({ id: `new-${nextId}`, name: `New person ${nextId}`, skills: [], maxHoursPerWeek: 40, unavailableDays: [] });
  renderPeople(byId<HTMLTableElement>("people-table"), byId("people-summary"), state.problem, inputsChanged);
  inputsChanged();
});
byId("add-shift").addEventListener("click", () => {
  while (state.problem.shifts.some((s) => s.id === `new-${nextId}`)) nextId++;
  state.problem.shifts.push({ id: `new-${nextId}`, name: "New shift", day: 0, start: "08:00", end: "16:00", required: 1 });
  nextId++;
  renderShifts(byId<HTMLTableElement>("shifts-table"), byId("shifts-summary"), state.problem, inputsChanged);
  inputsChanged();
});

// ---------- errors ----------
function clearErrors(): void {
  const box = byId("errors");
  box.hidden = true;
  clear(box);
}

function showErrors(title: string, errors: string[]): void {
  const box = byId("errors");
  clear(box);
  box.append(h("strong", {}, title));
  const ul = h("ul");
  for (const e of errors) ul.append(h("li", {}, e));
  box.append(ul);
  box.hidden = false;
}

// ---------- solving ----------
const STAGE_TEXT: Record<Stage, string> = {
  loading: "Loading the solver",
  empty: "Step 1 of 2: filling as many places as possible",
  fairness: "Step 2 of 2: making the plan fair",
  suggest: "Checking which rule changes would help",
};

let timer: number | undefined;

function setSolving(on: boolean): void {
  byId<HTMLButtonElement>("solve").disabled = on;
  byId("cancel").hidden = !on;
  if (!on && timer !== undefined) {
    clearInterval(timer);
    timer = undefined;
  }
}

async function solve(): Promise<void> {
  const errors = validateProblem(state.problem);
  if (errors.length) {
    showErrors("Please fix these before solving:", errors);
    byId("solve-line").textContent = "Not solved: the input has problems, see below.";
    byId("solve-sub").textContent = "";
    return;
  }
  clearErrors();
  const problem = structuredClone(state.problem);
  const json = JSON.stringify(problem);
  setSolving(true);
  const started = performance.now();
  let stage: Stage = "loading";
  const line = byId("solve-line");
  const sub = byId("solve-sub");
  line.replaceChildren(h("span", { class: "spinner", "aria-hidden": "true" }), "Solving...");
  const tick = () => {
    sub.textContent = `${fmt((performance.now() - started) / 1000, 1)} s. ${STAGE_TEXT[stage]}. Time limit ${TIME_LIMIT} s per step.`;
  };
  tick();
  timer = window.setInterval(tick, 100);
  try {
    const report = await client.solve(problem, TIME_LIMIT, (st) => {
      stage = st;
      tick();
    });
    const wallMs = performance.now() - started;
    setSolving(false);
    state.report = report;
    state.solvedProblem = problem;
    state.solvedJson = json;
    state.lastWallMs = wallMs;
    const check = renderResult(byId("result-body"), problem, report, TIME_LIMIT, wallMs, { onApply: applySuggestion, onCsv: downloadCsv, onShare: share });
    state.lastChecks = check.results.reduce((t, r) => t + (r.ok ? r.checks : 0), 0);
    line.textContent = `Done in ${fmt(wallMs / 1000, 1)} s.`;
    sub.textContent = report.solution.emptyPlaces > 0 ? "Some places stay empty. See \"Why not 100 percent?\" below." : "Every shift is full. See the roster below.";
    renderStats();
    renderCompareLive(byId("compare-live"), problem, report.solution.roster, byId<HTMLInputElement>("compare-toggle").checked);
    byId("result").scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
  } catch (error) {
    setSolving(false);
    if (error instanceof CancelledError) {
      line.textContent = "Cancelled.";
      sub.textContent = state.report ? "The last roster is kept below." : "No roster yet.";
    } else {
      line.textContent = "The solver stopped with an error.";
      sub.textContent = "";
      showErrors("Something went wrong:", [error instanceof Error ? error.message : String(error)]);
    }
  }
}

byId("solve").addEventListener("click", () => void solve());
byId("cancel").addEventListener("click", () => client.cancel());

function applySuggestion(change: Change): void {
  if (!state.solvedProblem) return;
  state.problem = applyChange(structuredClone(state.solvedProblem), change);
  renderEditor();
  void solve();
}

// ---------- export and share ----------
function downloadCsv(): void {
  if (!state.report || !state.solvedProblem) return;
  const csv = rosterCsv(state.solvedProblem, state.report.solution.roster);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = h("a", { href: url, download: `roster-${(state.solvedProblem.title || "team").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function share(): Promise<void> {
  const msg = document.getElementById("share-msg");
  const code = await encodeProblem(state.solvedProblem ?? state.problem);
  history.replaceState(null, "", `#${code}`);
  const link = location.href;
  try {
    await navigator.clipboard.writeText(link);
    if (msg) msg.textContent = "Link copied. It holds your team and rules, nothing is stored on a server.";
  } catch {
    if (msg) msg.textContent = "The link is now in the address bar. Copy it from there.";
  }
}

// ---------- static info ----------
function renderInfo(): void {
  byId("gap-text").textContent = String(MIP_GAP * 100);
  const rules = [
    "Every shift gets exactly the number of people it needs (or the page says which places stay empty and why).",
    "Everyone on a shift has the skill it needs.",
    "Nobody works on a day they marked as not available.",
    "Nobody works two shifts at the same time.",
    "At most one shift per person per day (can be switched off).",
    "Nobody works more than their weekly hours, or more than the daily maximum.",
    "Enough rest between two shifts, measured with real times, also across midnight.",
    "Nobody works more than the allowed days in a row, and everyone gets the minimum days off.",
  ];
  const list = byId("rules-list");
  clear(list);
  for (const r of rules) list.append(h("li", {}, r));

  const weights = byId("weights-list");
  clear(weights);
  for (const w of [
    "Empty places: always first. Step 1 finds the fewest possible, step 2 may not add any.",
    `Even hours: ${WEIGHTS.fairHours} per percentage point between the highest and lowest share of target hours.`,
    `Even night shifts: ${WEIGHTS.fairNights} per night shift (per full time week) between highest and lowest.`,
    `Even weekend shifts: ${WEIGHTS.fairWeekends} per weekend shift (per full time week) between highest and lowest.`,
    "The three fairness numbers above are multiplied by the fairness slider (0 to 10).",
    `Wished days off: ${WEIGHTS.preference} per shift on a day someone wished to have free.`,
    `Overtime: ${WEIGHTS.overtime} per hour above a person's target hours.`,
  ]) {
    weights.append(h("li", {}, w));
  }

  const findings = byId("findings");
  clear(findings);
  for (const f of keyFindings(bench)) findings.append(h("li", {}, f));
  byId("findings-note").textContent = `Measured on ${bench.measuredOn} with npm run bench (${bench.machine}).`;
  renderBenchTables(bench);
}

// ---------- fade in on scroll ----------
function setupReveal(): void {
  const items = document.querySelectorAll<HTMLElement>(".reveal");
  if (reducedMotion() || !("IntersectionObserver" in window)) {
    items.forEach((el) => el.classList.add("shown"));
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (e.isIntersecting) {
          e.target.classList.add("shown");
          io.unobserve(e.target);
        }
      }
    },
    { rootMargin: "0px 0px -8% 0px" },
  );
  items.forEach((el) => io.observe(el));
}

// ---------- compare toggle ----------
byId<HTMLInputElement>("compare-toggle").addEventListener("change", (e) => {
  const on = (e.target as HTMLInputElement).checked;
  renderCompareLive(byId("compare-live"), state.solvedProblem ?? state.problem, state.report?.solution.roster ?? null, on);
});

// ---------- start ----------
async function start(): Promise<void> {
  renderHero(byId("hero-art"), byId<HTMLButtonElement>("hero-pause"));
  renderInfo();
  const hash = location.hash.slice(1);
  if (hash.startsWith("z.") || hash.startsWith("j.")) {
    const shared = await decodeProblem(hash);
    if (shared && validateProblem(shared).length === 0) {
      state.presetId = null;
      state.problem = shared;
    } else {
      showErrors("The share link could not be read.", ["The example cafe is loaded instead."]);
    }
  }
  renderEditor();
  renderStats();
  setupReveal();
}

void start();
