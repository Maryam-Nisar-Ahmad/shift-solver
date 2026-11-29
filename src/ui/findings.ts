// Sentences for the "Key findings" strip and the stat cards. Every number
// comes from src/data/benchmark.json, which `npm run bench` writes by really
// solving the problems. Nothing here is typed by hand.

export interface BenchMetrics {
  emptyPlaces: number;
  hourSpread: number;
  nightSpread: number;
  weekendSpread: number;
  fairnessCost: number;
}

export interface BenchRow {
  title: string;
  people: number;
  shifts: number;
  places: number;
  quality: "optimal" | "within-gap" | "time-limit" | "failed";
  gapPercent: number | null;
  emptyProven: boolean;
  solveMs: number;
  greedyMs: number;
  checks: number;
  checkerOk: boolean;
  optimizer: BenchMetrics;
  greedy: BenchMetrics;
  byMetric: Record<"emptyPlaces" | "hourSpread" | "nightSpread" | "weekendSpread", "win" | "tie" | "loss">;
  overall: "win" | "tie" | "loss";
}

export interface BenchPreset extends BenchRow {
  id: string;
  explanations: Array<{
    shiftId: string;
    label: string;
    missing: number;
    skill: string | null;
    withSkill: number;
    notAvailable: string[];
    onShift: number;
    blocked: Array<{ rule: string; people: string[] }>;
    sentences: string[];
  }>;
  suggestions: Array<{ label: string; emptyBefore: number; emptyAfter: number }>;
  ideasChecked: number;
}

export interface Tally {
  win: number;
  tie: number;
  loss: number;
}

export interface Bench {
  measuredOn: string;
  machine: string;
  timeLimitSeconds: number;
  gapPercent: number;
  presets: BenchPreset[];
  random: Array<BenchRow & { seed: number }>;
  summary: {
    overall: Tally;
    emptyPlaces: Tally;
    hourSpread: Tally;
    nightSpread: Tally;
    weekendSpread: Tally;
    quality: { optimal: number; withinGap: number; timeLimit: number; failed: number };
    withEmptyPlaces: number;
    emptyPlacesSaved: number;
    maxSolveMs: number;
  };
  scaling: BenchRow[];
}

const sec = (ms: number) => (Math.round(ms / 100) / 10).toFixed(1);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const word = (n: number) => NUMBER_WORDS[n] ?? String(n);

export function keyFindings(bench: Bench): string[] {
  const full = bench.presets.filter((p) => p.optimizer.emptyPlaces === 0);
  const short = bench.presets.filter((p) => p.optimizer.emptyPlaces > 0);
  const out: string[] = [];

  // 1. The presets.
  const maxGap = Math.max(...full.map((p) => p.gapPercent ?? 100));
  const times = full.map((p) => p.solveMs);
  const allOk = full.every((p) => p.checkerOk && (p.quality === "optimal" || p.quality === "within-gap"));
  out.push(
    `For all ${word(full.length)} example teams the optimizer filled every place, passed every rule check, ` +
      (allOk
        ? `and proved each plan within ${bench.gapPercent} percent of the fairest one (worst gap ${maxGap} percent). `
        : `but not every plan was proven within ${bench.gapPercent} percent. `) +
      `Each took ${sec(Math.min(...times))} to ${sec(Math.max(...times))} seconds.`,
  );

  // 2. Optimizer versus the hand-made method.
  const s = bench.summary.overall;
  const ward = bench.presets.find((p) => p.id === "ward");
  let detail = "";
  if (ward) {
    const saved = ward.greedy.emptyPlaces - ward.optimizer.emptyPlaces;
    detail =
      ` On the hospital ward it ` +
      (saved > 0 ? `filled the ${plural(saved, "place", "places")} the hand-made method left empty and ` : "") +
      `cut the hour spread from ${ward.greedy.hourSpread} to ${ward.optimizer.hourSpread} points.`;
  }
  out.push(
    `Against a careful hand-made method, the optimizer was better on ${s.win} of ${bench.random.length} random teams, ` +
      `equal on ${s.tie} and worse on ${s.loss}.${detail}`,
  );

  // 3. The infeasible preset.
  const ws = short[0];
  if (ws) {
    // The short shift with the most skilled people away tells the story best.
    const night = [...ws.explanations]
      .filter((e) => e.skill && e.notAvailable.length > 0)
      .sort((a, b) => b.notAvailable.length - a.notAvailable.length)[0];
    let why = "";
    if (night) {
      const names = night.notAvailable;
      const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
      why =
        ` The reason is in the data: on ${night.label.split(" (")[0]} only ${night.withSkill} people have the ` +
        `"${night.skill}" skill, and ${names.length} of them (${list}) are not available that day.`;
    }
    out.push(
      `In the ${ws.title.toLowerCase()}, ${plural(ws.optimizer.emptyPlaces, "place", "places")} must stay empty` +
        (ws.emptyProven ? ", and the optimizer proves that fewer is not possible." : ".") +
        why,
    );
  }
  return out;
}
