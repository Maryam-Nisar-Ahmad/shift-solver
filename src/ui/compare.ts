// Optimizer versus hand-made method: side by side bars with the numbers
// written next to the bars, plus the tables from the benchmark run.

import { greedyRoster } from "../model/greedy";
import { compare, type Outcome } from "../model/metrics";
import type { Problem, Roster } from "../model/types";
import { clear, fmt, h, s } from "./dom";
import { icon } from "./icons";
import type { Bench, BenchRow, Tally } from "./findings";

let patternId = 0;

interface Measure {
  key: "emptyPlaces" | "hourSpread" | "nightSpread" | "weekendSpread";
  title: string;
  help: string;
  digits: number;
}

const MEASURES: Measure[] = [
  { key: "emptyPlaces", title: "Empty places", help: "Places nobody fills.", digits: 0 },
  { key: "hourSpread", title: "Hour spread", help: "Points between the highest and lowest share of target hours.", digits: 1 },
  { key: "nightSpread", title: "Night spread", help: "Night shifts per full time week, highest minus lowest.", digits: 2 },
  { key: "weekendSpread", title: "Weekend spread", help: "Weekend shifts per full time week, highest minus lowest.", digits: 2 },
];

export function verdictText(o: Outcome): string {
  return o === "win" ? "Optimizer better" : o === "tie" ? "Equal" : "Hand-made better";
}

function verdict(o: Outcome): HTMLElement {
  return h("div", { class: `verdict ${o}` }, icon(o === "win" ? "trophy" : o === "tie" ? "minus" : "x"), verdictText(o));
}

/** The big score at the top of the Compare tab, from the benchmark run. */
export function renderScore(container: HTMLElement, bench: Bench): void {
  clear(container);
  const t = bench.summary.overall;
  container.append(
    h("span", { class: "circle c-indigo", style: "width: 64px; height: 64px; border-radius: 20px" }, icon("trophy")),
    h(
      "div",
      { style: "flex: 1 1 260px" },
      h("div", { class: "big" }, "Optimizer against a careful hand-made method"),
      h("p", { class: "muted" }, `On ${bench.random.length} random teams, measured on ${bench.measuredOn}. Fewer empty places first, then fairness.`),
    ),
    h("span", { class: "badge", id: "score-badge" }, `${t.win} wins, ${t.tie} ties, ${t.loss} losses`),
  );
}

function bars(opt: number, greedy: number, digits: number, label: string): SVGElement {
  const id = `hatch-${patternId++}`;
  const width = 220;
  const left = 74;
  const room = width - left - 40;
  const max = Math.max(opt, greedy, 1e-9);
  const len = (v: number) => (v <= 0 ? 0 : Math.max(3, (room * v) / max));
  const row = (y: number, name: string, value: number, cls: string, fill?: string) => [
    s("text", { class: "bar-label", x: 0, y: y + 13 }, name),
    s("rect", { class: cls, x: left, y, width: len(value), height: 18, rx: 9, ...(fill ? { style: `fill: ${fill}` } : {}) }),
    s("text", { class: "bar-value", x: left + len(value) + 6, y: y + 13 }, fmt(value, digits)),
  ];
  return s(
    "svg",
    { viewBox: `0 0 ${width} 56`, role: "img", "aria-label": `${label}: optimizer ${fmt(opt, digits)}, hand-made ${fmt(greedy, digits)}` },
    s(
      "defs",
      {},
      s(
        "pattern",
        { id, width: 6, height: 6, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" },
        s("rect", { width: 6, height: 6, class: "greedy-fill" }),
        s("rect", { width: 2, height: 6, style: "fill: rgb(255 255 255 / 50%)" }),
      ),
    ),
    ...row(4, "Optimizer", opt, "opt-fill"),
    ...row(32, "Hand-made", greedy, "greedy-fill", `url(#${id})`),
  );
}

export function renderCompareLive(container: HTMLElement, problem: Problem, roster: Roster | null, on: boolean): void {
  clear(container);
  if (!on) return;
  if (!roster) {
    container.append(h("p", { class: "muted", style: "margin-top: 12px" }, "Press Solve first, then the two methods are compared here."));
    return;
  }
  const started = performance.now();
  const greedy = greedyRoster(problem);
  const ms = performance.now() - started;
  const c = compare(problem, roster, greedy);
  const grid = h("div", { class: "compare-grid", id: "compare-bars" });
  for (const m of MEASURES) {
    grid.append(
      h(
        "div",
        { class: "card metric lift" },
        h("h3", {}, m.title),
        h("p", { class: "muted" }, m.help, " Lower is better."),
        bars(c.optimizer[m.key], c.greedy[m.key], m.digits, m.title),
        verdict(c.byMetric[m.key]),
      ),
    );
  }
  container.append(
    h(
      "p",
      { class: "small muted", style: "margin-top: 12px" },
      h("span", { class: "key opt", "aria-hidden": "true" }),
      "Optimizer (solid)",
      h("span", { style: "display: inline-block; width: 16px" }),
      h("span", { class: "key greedy", "aria-hidden": "true" }),
      `Hand-made method (grey, striped). The hand-made roster took ${fmt(ms, 0)} ms and breaks ${c.greedy.ruleBreaks} rules. Overall: ${verdictText(c.overall).toLowerCase()}.`,
    ),
    grid,
  );
}

const QUALITY_TEXT: Record<BenchRow["quality"], string> = {
  optimal: "optimal",
  "within-gap": "within 5 percent",
  "time-limit": "time limit",
  failed: "failed",
};

function table(head: string[], rows: Array<Array<string | number>>, caption: string): HTMLTableElement {
  const t = h("table", { class: "data" }, h("caption", { class: "visually-hidden" }, caption));
  t.append(h("thead", {}, h("tr", {}, ...head.map((x) => h("th", { scope: "col" }, x)))));
  const body = h("tbody");
  for (const r of rows) body.append(h("tr", {}, ...r.map((x, i) => (i === 0 ? h("th", { scope: "row" }, String(x)) : h("td", {}, String(x))))));
  t.append(body);
  return t;
}

const vs = (a: number, b: number, digits = 1) => `${fmt(a, digits)} vs ${fmt(b, digits)}`;
const secs = (ms: number) => `${fmt(ms / 1000, 1)} s`;
const gapText = (r: BenchRow) => (r.gapPercent === null ? "unknown" : `${fmt(r.gapPercent, 1)} %`);

export function renderBenchTables(bench: Bench): void {
  const sum = bench.summary;
  const tallyRow = (name: string, t: Tally) => [name, t.win, t.tie, t.loss];
  const randomBox = document.getElementById("random-table")!;
  clear(randomBox);
  randomBox.append(
    table(
      ["Measure", "Optimizer better", "Equal", "Hand-made better"],
      [
        tallyRow("Overall", sum.overall),
        tallyRow("Empty places", sum.emptyPlaces),
        tallyRow("Hour spread", sum.hourSpread),
        tallyRow("Night spread", sum.nightSpread),
        tallyRow("Weekend spread", sum.weekendSpread),
      ],
      "Wins, ties and losses on 30 random teams",
    ),
  );
  const q = sum.quality;
  document.getElementById("random-note")!.textContent =
    `Seeded random teams of ${Math.min(...bench.random.map((r) => r.people))} to ${Math.max(...bench.random.map((r) => r.people))} people, ` +
    `measured on ${bench.measuredOn} (${bench.machine}), ${bench.timeLimitSeconds} second limit. ` +
    `Status: ${q.optimal} optimal, ${q.withinGap} within ${bench.gapPercent} percent, ${q.timeLimit} stopped at the time limit, ${q.failed} failed. ` +
    `Every plan passed the rule checker. "Overall" means fewer empty places first, then the fairness score.`;

  randomBox.parentElement?.querySelector("details.more")?.remove();
  const details = h("details", { class: "more", style: "margin-top: 6px" }, h("summary", {}, "Show all 30 teams"));
  details.append(
    h(
      "div",
      { class: "table-scroll" },
      table(
        ["Team", "People", "Places", "Status", "Gap", "Time", "Empty places", "Hour spread", "Weekend spread", "Overall"],
        bench.random.map((r) => [
          `Seed ${r.seed}`,
          r.people,
          r.places,
          QUALITY_TEXT[r.quality],
          gapText(r),
          secs(r.solveMs),
          vs(r.optimizer.emptyPlaces, r.greedy.emptyPlaces, 0),
          vs(r.optimizer.hourSpread, r.greedy.hourSpread),
          vs(r.optimizer.weekendSpread, r.greedy.weekendSpread, 2),
          verdictText(r.overall),
        ]),
        "All 30 random teams",
      ),
    ),
  );
  randomBox.after(details);

  const presetBox = document.getElementById("preset-table")!;
  clear(presetBox);
  presetBox.append(
    table(
      ["Example", "People", "Status", "Gap", "Time", "Empty places", "Hour spread", "Night spread", "Weekend spread", "Overall"],
      bench.presets.map((r) => [
        r.title,
        r.people,
        QUALITY_TEXT[r.quality],
        gapText(r),
        secs(r.solveMs),
        vs(r.optimizer.emptyPlaces, r.greedy.emptyPlaces, 0),
        vs(r.optimizer.hourSpread, r.greedy.hourSpread),
        vs(r.optimizer.nightSpread, r.greedy.nightSpread, 2),
        vs(r.optimizer.weekendSpread, r.greedy.weekendSpread, 2),
        verdictText(r.overall),
      ]),
      "Optimizer versus hand-made method on the examples",
    ),
  );
  presetBox.after(h("p", { class: "small muted", style: "margin-top: 6px" }, "Each cell: optimizer vs hand-made. Lower is better."));

  const scalingBox = document.getElementById("scaling-table")!;
  clear(scalingBox);
  scalingBox.append(
    table(
      ["People", "Shifts", "Places", "Status", "Gap", "Solve time", "Empty places", "Hour spread"],
      bench.scaling.map((r) => [
        r.people,
        r.shifts,
        r.places,
        QUALITY_TEXT[r.quality],
        gapText(r),
        secs(r.solveMs),
        vs(r.optimizer.emptyPlaces, r.greedy.emptyPlaces, 0),
        vs(r.optimizer.hourSpread, r.greedy.hourSpread),
      ]),
      "Solve time by team size",
    ),
  );
  document.getElementById("scaling-note")!.textContent =
    `One generated team per size, measured on ${bench.measuredOn} in Node.js (${bench.machine}). In a browser it is usually a bit slower. ` +
    `"Gap" is how far the plan may still be from the best one. Empty places and hour spread: optimizer vs hand-made.`;
}
