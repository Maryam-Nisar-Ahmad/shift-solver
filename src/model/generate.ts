// Makes random but realistic test problems from a seed. The same seed always
// gives the same problem, so tests and measurements can be repeated.

import { shiftHours } from "./time";
import { DAY_SHORT, DAYS_IN_PERIOD, type Person, type Problem, type Shift } from "./types";

/** Small seeded random number generator (mulberry32). Returns numbers in [0, 1). */
export function randomFrom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SHIFT_TYPES: Array<{ key: string; name: string; start: string; end: string; skill?: string }> = [
  { key: "early", name: "Early", start: "06:00", end: "14:00" },
  { key: "late", name: "Late", start: "14:00", end: "22:00" },
  { key: "night", name: "Night", start: "22:00", end: "06:00", skill: "night" },
  { key: "day", name: "Day", start: "09:00", end: "17:00" },
  { key: "lead", name: "Lead", start: "08:00", end: "16:00", skill: "lead" },
  { key: "short", name: "Short", start: "10:00", end: "14:00" },
];

const NAMES = [
  "Ada", "Ben", "Cleo", "Dan", "Eva", "Finn", "Gul", "Hana", "Ivo", "Jule", "Karl", "Lina", "Max", "Nia", "Ole",
  "Pia", "Rami", "Sofi", "Theo", "Uma", "Vera", "Wim", "Yara", "Zeki",
];

export interface GenerateOptions {
  people: number;
  /** Share of the team's possible hours that the shifts need (0.6 to 0.9 is normal). */
  load?: number;
}

export function generateProblem(seed: number, options: GenerateOptions): Problem {
  const rand = randomFrom(seed);
  const pick = <T>(list: T[]): T => list[Math.floor(rand() * list.length)];
  const load = options.load ?? 0.65 + rand() * 0.25;

  // People.
  const people: Person[] = [];
  for (let i = 0; i < options.people; i++) {
    const skills: string[] = [];
    if (rand() < 0.45) skills.push("night");
    if (rand() < 0.3) skills.push("lead");
    const unavailableDays: number[] = [];
    const away = rand() < 0.5 ? 0 : rand() < 0.7 ? 1 : 2;
    while (unavailableDays.length < away) {
      const d = Math.floor(rand() * DAYS_IN_PERIOD);
      if (!unavailableDays.includes(d)) unavailableDays.push(d);
    }
    const person: Person = {
      id: `p${i + 1}`,
      name: `${NAMES[i % NAMES.length]}${i >= NAMES.length ? ` ${Math.floor(i / NAMES.length) + 1}` : ""}`,
      skills,
      maxHoursPerWeek: pick([20, 24, 30, 32, 40, 40, 40]),
      unavailableDays: unavailableDays.sort(),
    };
    if (rand() < 0.3) person.preferredDaysOff = [Math.floor(rand() * DAYS_IN_PERIOD)];
    people.push(person);
  }

  // Shift types: always early and late, plus one or two others.
  const extra = SHIFT_TYPES.slice(2);
  const types = [SHIFT_TYPES[0], SHIFT_TYPES[1]];
  const wanted = 1 + Math.floor(rand() * 2);
  while (types.length < 2 + wanted) {
    const t = pick(extra);
    if (!types.includes(t)) types.push(t);
  }

  // Demand: aim for "load" times the hours the team can give. A person can
  // give at most 5 shifts (two days off), and at most their weekly hours.
  const capacity = people.reduce((t, p) => t + Math.min(p.maxHoursPerWeek, 40), 0);
  const avgHours =
    types.reduce((t, ty) => t + shiftHours({ id: "", name: "", day: 0, start: ty.start, end: ty.end, required: 1 }), 0) /
    types.length;
  const weekendFactor = 0.7;
  const slots = types.length * (5 + 2 * weekendFactor);
  const perSlot = (load * capacity) / avgHours / slots;

  const shifts: Shift[] = [];
  for (const ty of types) {
    // Skilled shifts need fewer people.
    const share = ty.skill ? 0.5 : 1;
    for (let day = 0; day < DAYS_IN_PERIOD; day++) {
      const base = perSlot * share * (day >= 5 ? weekendFactor : 1);
      const required = Math.max(1, Math.round(base * (0.8 + rand() * 0.4)));
      const shift: Shift = {
        id: `${ty.key}-${DAY_SHORT[day].toLowerCase()}`,
        name: ty.name,
        day,
        start: ty.start,
        end: ty.end,
        required,
      };
      if (ty.skill) shift.skill = ty.skill;
      shifts.push(shift);
    }
  }

  return {
    title: `Random team ${seed}`,
    people,
    shifts,
    rules: {
      maxHoursPerDay: 10,
      minRestHours: 11,
      maxDaysInRow: 5,
      oneShiftPerDay: true,
      minDaysOff: 2,
      fairnessWeight: 5,
    },
  };
}

/** The 30 problems of the random test: seeds 1 to 30, team sizes from 6 to 16. */
export const RANDOM_SIZES = [6, 8, 10, 12, 14, 16];
export function randomTestProblems(): Problem[] {
  return Array.from({ length: 30 }, (_, i) => generateProblem(i + 1, { people: RANDOM_SIZES[i % RANDOM_SIZES.length] }));
}

/** Team sizes for the scaling table. */
export const SCALING_SIZES = [10, 20, 40, 60];
export function scalingProblems(): Problem[] {
  return SCALING_SIZES.map((n) => generateProblem(1000 + n, { people: n, load: 0.75 }));
}
