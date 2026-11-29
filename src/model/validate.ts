// Checks the input before solving and returns plain error messages.

import { isTime } from "./time";
import { DAY_NAMES, type Problem } from "./types";

export function validateProblem(problem: Problem): string[] {
  const errors: string[] = [];
  const { people, shifts, rules } = problem;

  if (people.length === 0) errors.push("Add at least one person.");
  if (shifts.length === 0) errors.push("Add at least one shift.");

  const names = new Set<string>();
  people.forEach((p, i) => {
    const row = `Person ${i + 1}`;
    const name = p.name.trim();
    if (!name) errors.push(`${row}: the name is empty.`);
    else if (names.has(name.toLowerCase())) errors.push(`${row}: the name "${name}" is used twice.`);
    names.add(name.toLowerCase());
    const label = name || row;
    if (!Number.isFinite(p.maxHoursPerWeek) || p.maxHoursPerWeek < 0) {
      errors.push(`${label}: weekly hours must be 0 or more.`);
    } else if (p.maxHoursPerWeek > 80) {
      errors.push(`${label}: weekly hours above 80 are not allowed.`);
    }
    if (p.targetHours !== undefined) {
      if (!Number.isFinite(p.targetHours) || p.targetHours < 0) errors.push(`${label}: target hours must be 0 or more.`);
      else if (p.targetHours > p.maxHoursPerWeek) errors.push(`${label}: target hours can not be above the weekly maximum.`);
    }
  });

  shifts.forEach((s, i) => {
    const label = s.name.trim() ? `${DAY_NAMES[s.day] ?? "?"} ${s.name.trim()}` : `Shift ${i + 1}`;
    if (!s.name.trim()) errors.push(`Shift ${i + 1}: the name is empty.`);
    if (!Number.isInteger(s.day) || s.day < 0 || s.day > 6) errors.push(`${label}: pick a day.`);
    if (!isTime(s.start)) errors.push(`${label}: start time "${s.start}" is not like 08:30.`);
    if (!isTime(s.end)) errors.push(`${label}: end time "${s.end}" is not like 16:00.`);
    if (!Number.isInteger(s.required) || s.required < 1) errors.push(`${label}: people needed must be a whole number, 1 or more.`);
    else if (s.required > 50) errors.push(`${label}: more than 50 people on one shift is not allowed.`);
  });

  const nonNegative = (value: number | null, text: string) => {
    if (value !== null && (!Number.isFinite(value) || value < 0)) errors.push(`${text} must be 0 or more.`);
  };
  nonNegative(rules.maxHoursPerDay, "Max hours per day");
  nonNegative(rules.minRestHours, "Minimum rest");
  nonNegative(rules.maxDaysInRow, "Max days in a row");
  nonNegative(rules.minDaysOff, "Days off");
  if (rules.minRestHours > 24) errors.push("Minimum rest above 24 hours is not allowed.");
  if (rules.minDaysOff !== null && rules.minDaysOff > 7) errors.push("Days off can not be more than 7.");
  if (rules.maxDaysInRow !== null && !Number.isInteger(rules.maxDaysInRow)) errors.push("Max days in a row must be a whole number.");
  if (rules.minDaysOff !== null && !Number.isInteger(rules.minDaysOff)) errors.push("Days off must be a whole number.");
  if (!(rules.fairnessWeight >= 0 && rules.fairnessWeight <= 10)) errors.push("Fairness must be between 0 and 10.");
  return errors;
}
