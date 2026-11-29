import { DAY_SHORT, DAYS_IN_PERIOD, type Problem, type Shift } from "../model/types";

export interface Preset {
  id: string;
  title: string;
  /** A short story that explains the example. */
  story: string;
  problem: Problem;
}

/**
 * The same shift on every day of the week. `required` is one number for all
 * days, or seven numbers (Monday to Sunday). A 0 means no shift that day.
 */
export function everyDay(
  key: string,
  name: string,
  start: string,
  end: string,
  required: number | number[],
  skill?: string,
): Shift[] {
  const shifts: Shift[] = [];
  for (let day = 0; day < DAYS_IN_PERIOD; day++) {
    const need = Array.isArray(required) ? required[day] : required;
    if (need <= 0) continue;
    const shift: Shift = { id: `${key}-${DAY_SHORT[day].toLowerCase()}`, name, day, start, end, required: need };
    if (skill) shift.skill = skill;
    shifts.push(shift);
  }
  return shifts;
}

/** Monday to Friday get the first number, Saturday and Sunday the second. */
export function weekdayWeekend(weekday: number, weekend: number): number[] {
  return [weekday, weekday, weekday, weekday, weekday, weekend, weekend];
}
