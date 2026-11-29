import type { Person } from "../model/types";
import { everyDay, weekdayWeekend, type Preset } from "./helpers";

// Days: 0 Monday, 1 Tuesday, 2 Wednesday, 3 Thursday, 4 Friday, 5 Saturday, 6 Sunday.
const nurses: Person[] = [
  { id: "anna", name: "Anna", skills: ["night", "lead"], maxHoursPerWeek: 40, unavailableDays: [] },
  { id: "bilal", name: "Bilal", skills: ["night"], maxHoursPerWeek: 40, unavailableDays: [5, 6] },
  { id: "chiara", name: "Chiara", skills: ["lead"], maxHoursPerWeek: 40, unavailableDays: [], preferredDaysOff: [2] },
  { id: "david", name: "David", skills: ["night"], maxHoursPerWeek: 40, unavailableDays: [0] },
  { id: "elif", name: "Elif", skills: ["lead"], maxHoursPerWeek: 32, unavailableDays: [4] },
  { id: "frank", name: "Frank", skills: ["night", "lead"], maxHoursPerWeek: 40, unavailableDays: [] },
  { id: "greta", name: "Greta", skills: [], maxHoursPerWeek: 40, unavailableDays: [], preferredDaysOff: [5, 6] },
  { id: "hamid", name: "Hamid", skills: ["night"], maxHoursPerWeek: 40, unavailableDays: [3] },
  { id: "ines", name: "Ines", skills: [], maxHoursPerWeek: 24, unavailableDays: [0, 1] },
  { id: "jan", name: "Jan", skills: [], maxHoursPerWeek: 40, unavailableDays: [] },
  { id: "kim", name: "Kim", skills: ["lead"], maxHoursPerWeek: 32, unavailableDays: [6] },
  { id: "lukas", name: "Lukas", skills: [], maxHoursPerWeek: 24, unavailableDays: [2, 3] },
];

export const ward: Preset = {
  id: "ward",
  title: "Hospital ward",
  story:
    "A hospital ward runs around the clock in three 8 hour shifts. Every early and late shift needs a lead nurse plus helpers, " +
    "and the night shift needs two nurses trained for nights. Twelve nurses, some part time, some with fixed days off.",
  problem: {
    title: "Hospital ward",
    people: nurses,
    shifts: [
      ...everyDay("early-lead", "Early lead", "06:00", "14:00", 1, "lead"),
      ...everyDay("early", "Early", "06:00", "14:00", weekdayWeekend(2, 1)),
      ...everyDay("late-lead", "Late lead", "14:00", "22:00", 1, "lead"),
      ...everyDay("late", "Late", "14:00", "22:00", 1),
      ...everyDay("night", "Night", "22:00", "06:00", 2, "night"),
    ],
    rules: {
      maxHoursPerDay: 10,
      minRestHours: 11,
      maxDaysInRow: 5,
      oneShiftPerDay: true,
      minDaysOff: 2,
      fairnessWeight: 5,
    },
  },
};
