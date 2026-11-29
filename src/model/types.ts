// Basic data types used everywhere in the project.
//
// The planning period is always one week: day 0 is Monday, day 6 is Sunday.
// Times are written as "HH:MM" in 24 hour form. A shift whose end time is
// earlier than (or equal to) its start time ends on the next day, for example
// a night shift from "22:00" to "06:00".

export const DAYS_IN_PERIOD = 7;
export const DAY_NAMES = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;
export const DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

export interface Person {
  id: string;
  name: string;
  /** Skills such as "night" or "barista". */
  skills: string[];
  /** Most hours this person may work in the week. */
  maxHoursPerWeek: number;
  /** Days (0 to 6) this person cannot work at all. */
  unavailableDays: number[];
  /** Days (0 to 6) this person would like to have free. A wish, not a rule. */
  preferredDaysOff?: number[];
}

export interface Shift {
  id: string;
  name: string;
  /** Day the shift starts on (0 = Monday). */
  day: number;
  start: string;
  end: string;
  /** How many people this shift needs. */
  required: number;
  /** Skill every person on this shift must have. Empty means anyone. */
  skill?: string;
}

export interface Rules {
  /** Most hours one person may work on one day. null means no limit. */
  maxHoursPerDay: number | null;
  /** Fewest hours between the end of one shift and the start of the next. */
  minRestHours: number;
  /** Most days in a row one person may work. null means no limit. */
  maxDaysInRow: number | null;
  /** If true, nobody works two shifts that start on the same day. */
  oneShiftPerDay: boolean;
  /** Fewest free days every person gets in the week. null means no rule. */
  minDaysOff: number | null;
  /** How much the optimizer cares about fairness, 0 (not at all) to 10. */
  fairnessWeight: number;
}

export interface Problem {
  title: string;
  people: Person[];
  shifts: Shift[];
  rules: Rules;
}

/** For each shift id, the ids of the people who work it. */
export type Roster = Record<string, string[]>;

export type SolveStatus =
  | "optimal" // best possible plan under all rules
  | "time-limit" // stopped at the time limit, plan is good but may not be the best
  | "relaxed" // rules could not all be met, this plan leaves some places empty
  | "failed"; // nothing usable was found

export interface Solution {
  status: SolveStatus;
  roster: Roster;
  /** Empty places per shift id, only filled for a relaxed plan. */
  shortages: Record<string, number>;
  objective: number | null;
  solveMs: number;
}
