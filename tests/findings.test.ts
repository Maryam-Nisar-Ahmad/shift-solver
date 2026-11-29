import { describe, expect, it } from "vitest";
import benchJson from "../src/data/benchmark.json";
import { keyFindings, type Bench } from "../src/ui/findings";

const bench = benchJson as unknown as Bench;

describe("key findings", () => {
  it("are three sentences built from the benchmark data", () => {
    const f = keyFindings(bench);
    expect(f).toHaveLength(3);
    const s = bench.summary.overall;
    expect(f[1]).toContain(`better on ${s.win} of ${bench.random.length} random teams, equal on ${s.tie} and worse on ${s.loss}`);
    const short = bench.presets.find((p) => p.optimizer.emptyPlaces > 0)!;
    expect(f[2]).toContain(`${short.optimizer.emptyPlaces} places must stay empty`);
  });

  it("change when the data changes (nothing is typed by hand)", () => {
    const changed: Bench = structuredClone(bench);
    changed.summary.overall = { win: 1, tie: 2, loss: 27 };
    expect(keyFindings(changed)[1]).toContain("better on 1 of 30 random teams, equal on 2 and worse on 27");
  });

  it("never use long dashes", () => {
    // 0x2013 and 0x2014 are the two long dash characters.
    const longDash = new RegExp(`[${String.fromCharCode(0x2013)}${String.fromCharCode(0x2014)}]`);
    for (const f of keyFindings(bench)) expect(f).not.toMatch(longDash);
  });
});
