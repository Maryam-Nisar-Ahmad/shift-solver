import { everyDay, weekdayWeekend, type Preset } from "./helpers";

// Days: 0 Monday, 1 Tuesday, 2 Wednesday, 3 Thursday, 4 Friday, 5 Saturday, 6 Sunday.
export const cafe: Preset = {
  id: "cafe",
  title: "Corner cafe",
  story:
    "A small cafe is open every day from 07:00 to 19:00. Each half day needs one barista at the coffee bar, " +
    "and the busy weekend also needs a second person on the floor. Six people share the work, two of them students with few hours.",
  problem: {
    title: "Corner cafe",
    people: [
      { id: "lena", name: "Lena", skills: ["barista"], maxHoursPerWeek: 40, unavailableDays: [], preferredDaysOff: [6] },
      { id: "tom", name: "Tom", skills: ["barista"], maxHoursPerWeek: 30, unavailableDays: [2] },
      { id: "sara", name: "Sara", skills: ["barista"], maxHoursPerWeek: 20, unavailableDays: [0, 1] },
      { id: "ali", name: "Ali", skills: ["barista"], maxHoursPerWeek: 30, unavailableDays: [], preferredDaysOff: [4] },
      { id: "jonas", name: "Jonas", skills: [], maxHoursPerWeek: 30, unavailableDays: [3] },
      { id: "mia", name: "Mia", skills: [], maxHoursPerWeek: 18, unavailableDays: [0, 1, 2] },
    ],
    shifts: [
      ...everyDay("bar-am", "Bar morning", "07:00", "13:00", 1, "barista"),
      ...everyDay("floor-am", "Floor morning", "07:00", "13:00", 1),
      ...everyDay("bar-pm", "Bar afternoon", "13:00", "19:00", 1, "barista"),
      ...everyDay("floor-pm", "Floor afternoon", "13:00", "19:00", weekdayWeekend(0, 1)),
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
