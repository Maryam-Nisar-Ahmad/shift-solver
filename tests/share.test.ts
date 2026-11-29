import { describe, expect, it } from "vitest";
import { decodeProblem, encodeProblem, rosterCsv } from "../src/model/share";
import type { Problem } from "../src/model/types";
import { PRESETS } from "../src/presets";

describe("share link", () => {
  it("gives back the same problem", async () => {
    for (const preset of PRESETS) {
      const code = await encodeProblem(preset.problem);
      expect(code.startsWith("z.")).toBe(true);
      expect(code).toMatch(/^[A-Za-z0-9._-]+$/);
      expect(await decodeProblem(code)).toEqual(preset.problem);
    }
  });
  it("is short enough for a URL", async () => {
    const code = await encodeProblem(PRESETS[3].problem);
    expect(code.length).toBeLessThan(4000);
  });
  it("returns null for a broken code", async () => {
    expect(await decodeProblem("z.not-real")).toBeNull();
    expect(await decodeProblem("hello")).toBeNull();
    expect(await decodeProblem("j." + btoa("[1,2]"))).toBeNull();
  });
});

describe("csv export", () => {
  it("writes one row per person and lists empty places", () => {
    const problem: Problem = {
      title: "csv",
      people: [
        { id: "a", name: "Ana, Jr.", skills: [], maxHoursPerWeek: 40, unavailableDays: [] },
        { id: "b", name: "Ben", skills: [], maxHoursPerWeek: 40, unavailableDays: [] },
      ],
      shifts: [
        { id: "n", name: "Night", day: 0, start: "22:00", end: "06:00", required: 2 },
        { id: "e", name: "Early", day: 2, start: "06:00", end: "14:00", required: 1 },
      ],
      rules: { maxHoursPerDay: null, minRestHours: 11, maxDaysInRow: null, oneShiftPerDay: true, minDaysOff: null, fairnessWeight: 0 },
    };
    const csv = rosterCsv(problem, { n: ["a"], e: ["a"] });
    expect(csv.split("\r\n")).toEqual([
      "Person,Monday,Tuesday,Wednesday,Thursday,Friday,Saturday,Sunday,Hours",
      '"Ana, Jr.",Night 22:00 to 06:00,,Early 06:00 to 14:00,,,,,16',
      "Ben,,,,,,,,0",
      "Empty places,Night: 1,,,,,,,",
      "",
    ]);
  });
});
