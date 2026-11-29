import type { Person } from "../model/types";
import { everyDay, weekdayWeekend, type Preset } from "./helpers";

// Days: 0 Monday, 1 Tuesday, 2 Wednesday, 3 Thursday, 4 Friday, 5 Saturday, 6 Sunday.
const agent = (id: string, name: string, maxHoursPerWeek: number, extra: Partial<Person> = {}): Person => ({
  id,
  name,
  skills: [],
  maxHoursPerWeek,
  unavailableDays: [],
  ...extra,
});

const agents: Person[] = [
  agent("amira", "Amira", 40, { skills: ["expert"] }),
  agent("ben", "Ben", 40),
  agent("carla", "Carla", 40, { skills: ["expert"], unavailableDays: [4] }),
  agent("dennis", "Dennis", 30),
  agent("emma", "Emma", 40, { preferredDaysOff: [0] }),
  agent("farid", "Farid", 40, { skills: ["expert"] }),
  agent("gina", "Gina", 20, { unavailableDays: [0, 1, 2] }),
  agent("hugo", "Hugo", 40),
  agent("irina", "Irina", 30, { skills: ["expert"], preferredDaysOff: [5, 6] }),
  agent("jakob", "Jakob", 40, { unavailableDays: [6] }),
  agent("kemal", "Kemal", 40),
  agent("laura", "Laura", 30, { unavailableDays: [2] }),
  agent("marek", "Marek", 40, { skills: ["expert"] }),
  agent("nora", "Nora", 20, { unavailableDays: [3, 4] }),
  agent("omar", "Omar", 40),
  agent("paula", "Paula", 40, { preferredDaysOff: [4] }),
  agent("quinn", "Quinn", 30),
  agent("rosa", "Rosa", 20, { unavailableDays: [5, 6] }),
  agent("sven", "Sven", 40, { skills: ["expert"], unavailableDays: [1] }),
  agent("tara", "Tara", 30),
];

export const callcenter: Preset = {
  id: "callcenter",
  title: "Call center",
  story:
    "A customer help line takes calls from 08:00 to 21:00 on weekdays and has a smaller team at the weekend. " +
    "Four overlapping shifts cover the busy hours, and an expert desk needs people with the expert skill. Twenty agents.",
  problem: {
    title: "Call center",
    people: agents,
    shifts: [
      ...everyDay("morning", "Morning", "08:00", "14:00", weekdayWeekend(5, 2)),
      ...everyDay("midday", "Midday", "11:00", "17:00", weekdayWeekend(4, 2)),
      ...everyDay("evening", "Evening", "15:00", "21:00", weekdayWeekend(4, 2)),
      ...everyDay("expert", "Expert desk", "09:00", "17:00", weekdayWeekend(2, 1), "expert"),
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
