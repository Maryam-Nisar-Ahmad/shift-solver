import { ward } from "./ward";
import type { Preset } from "./helpers";

const WHOLE_WEEK = [0, 1, 2, 3, 4, 5, 6];

// The same hospital ward as in ward.ts, in a bad week: two of the five night
// nurses are away. Everything else is the same.
export const wardShort: Preset = {
  id: "ward-short",
  title: "Ward with too few night nurses",
  story:
    "The same hospital ward in a bad week: David is away on a training course and Hamid is on holiday. " +
    "Only three night nurses are left, and Bilal never works at the weekend. Can the rules still be met?",
  problem: {
    ...ward.problem,
    title: "Ward with too few night nurses",
    people: ward.problem.people.map((p) =>
      p.id === "david" || p.id === "hamid" ? { ...p, unavailableDays: WHOLE_WEEK } : p,
    ),
  },
};
