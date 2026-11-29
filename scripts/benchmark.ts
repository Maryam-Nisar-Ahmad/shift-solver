// Measures the optimizer and the hand-made method, and writes every number to
// src/data/benchmark.json. The page reads its "Key findings", comparison and
// scaling tables from that file, so no number on the page is typed by hand.
//
// Run with:  npm run bench
// It takes a few minutes, because it really solves every problem.

import { writeFileSync, mkdirSync } from "node:fs";
import os from "node:os";
import loadHighs from "highs";
import { checkRules } from "../src/model/checkRules";
import { randomTestProblems, scalingProblems } from "../src/model/generate";
import { greedyRoster } from "../src/model/greedy";
import { compare, type Comparison, type Outcome } from "../src/model/metrics";
import { solveAndExplain } from "../src/model/report";
import type { HighsLike } from "../src/model/solve";
import type { Problem } from "../src/model/types";
import { PRESETS } from "../src/presets";

const highs = (await loadHighs()) as unknown as HighsLike;

function places(problem: Problem): number {
  return problem.shifts.reduce((t, s) => t + s.required, 0);
}

const round = (n: number, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;

function run(problem: Problem) {
  const report = solveAndExplain(highs, problem);
  const { solution } = report;
  const greedyStart = performance.now();
  const greedy = greedyRoster(problem);
  const greedyMs = performance.now() - greedyStart;
  const check = checkRules(problem, solution.roster);
  const nonDemand = check.results.filter((r) => r.id !== "demand").reduce((t, r) => t + r.problems.length, 0);
  if (nonDemand > 0) throw new Error(`${problem.title}: the solver plan breaks a rule. Stopping.`);
  const c: Comparison = compare(problem, solution.roster, greedy);
  return {
    report,
    row: {
      title: problem.title,
      people: problem.people.length,
      shifts: problem.shifts.length,
      places: places(problem),
      quality: solution.quality,
      gapPercent: solution.gap === null ? null : round(solution.gap * 100),
      emptyProven: solution.emptyProven,
      solveMs: Math.round(solution.solveMs),
      stage1Ms: Math.round(solution.stage1Ms),
      stage2Ms: Math.round(solution.stage2Ms),
      greedyMs: round(greedyMs, 1),
      checks: check.totalChecks,
      checkerOk: nonDemand === 0,
      optimizer: roundMetrics(c.optimizer),
      greedy: roundMetrics(c.greedy),
      byMetric: c.byMetric,
      overall: c.overall,
    },
  };
}

function roundMetrics(m: Comparison["optimizer"]) {
  return {
    emptyPlaces: m.emptyPlaces,
    hourSpread: round(m.hourSpread, 1),
    nightSpread: round(m.nightSpread, 2),
    weekendSpread: round(m.weekendSpread, 2),
    fairnessCost: round(m.fairnessCost, 1),
  };
}

function tally(outcomes: Outcome[]) {
  return {
    win: outcomes.filter((o) => o === "win").length,
    tie: outcomes.filter((o) => o === "tie").length,
    loss: outcomes.filter((o) => o === "loss").length,
  };
}

const log = (text: string) => process.stdout.write(text + "\n");

log("Presets");
const presets = PRESETS.map((preset) => {
  const { report, row } = run(preset.problem);
  log(`  ${preset.id}: ${row.quality} gap ${row.gapPercent}% ${row.solveMs} ms, empty ${row.optimizer.emptyPlaces} vs ${row.greedy.emptyPlaces}, ${row.overall}`);
  return {
    id: preset.id,
    ...row,
    explanations: report.explanations.map((e) => ({
      shiftId: e.shiftId,
      label: e.label,
      missing: e.missing,
      skill: e.skill,
      withSkill: e.withSkill,
      notAvailable: e.notAvailable,
      onShift: e.onShift,
      blocked: e.blocked.map((b) => ({ rule: b.rule, people: b.people })),
      sentences: e.sentences,
    })),
    suggestions: report.suggestions.map((s) => ({ label: s.label, emptyBefore: s.emptyBefore, emptyAfter: s.emptyAfter })),
    ideasChecked: report.ideasChecked,
  };
});

log("Random test (30 problems)");
const random = randomTestProblems().map((problem, i) => {
  const { row } = run(problem);
  log(`  ${i + 1}: ${row.people} people, ${row.quality} gap ${row.gapPercent}% ${row.solveMs} ms, empty ${row.optimizer.emptyPlaces} vs ${row.greedy.emptyPlaces}, ${row.overall}`);
  return { seed: i + 1, ...row };
});

log("Scaling");
const scaling = scalingProblems().map((problem) => {
  const { row } = run(problem);
  log(`  ${row.people} people: ${row.quality} gap ${row.gapPercent}% ${row.solveMs} ms, empty ${row.optimizer.emptyPlaces} vs ${row.greedy.emptyPlaces}, ${row.overall}`);
  return row;
});

const summary = {
  overall: tally(random.map((r) => r.overall)),
  emptyPlaces: tally(random.map((r) => r.byMetric.emptyPlaces)),
  hourSpread: tally(random.map((r) => r.byMetric.hourSpread)),
  nightSpread: tally(random.map((r) => r.byMetric.nightSpread)),
  weekendSpread: tally(random.map((r) => r.byMetric.weekendSpread)),
  quality: {
    optimal: random.filter((r) => r.quality === "optimal").length,
    withinGap: random.filter((r) => r.quality === "within-gap").length,
    timeLimit: random.filter((r) => r.quality === "time-limit").length,
    failed: random.filter((r) => r.quality === "failed").length,
  },
  withEmptyPlaces: random.filter((r) => r.optimizer.emptyPlaces > 0).length,
  emptyPlacesSaved: random.reduce((t, r) => t + (r.greedy.emptyPlaces - r.optimizer.emptyPlaces), 0),
  maxSolveMs: Math.max(...random.map((r) => r.solveMs)),
};

const data = {
  measuredOn: new Date().toISOString().slice(0, 10),
  machine: `Node.js ${process.version}, ${os.cpus()[0]?.model.trim() ?? "unknown CPU"}`,
  timeLimitSeconds: 20,
  gapPercent: 5,
  presets,
  random,
  summary,
  scaling,
};

mkdirSync("src/data", { recursive: true });
writeFileSync("src/data/benchmark.json", JSON.stringify(data, null, 2) + "\n");
log(`Summary: ${JSON.stringify(summary)}`);
log("Wrote src/data/benchmark.json");
