// All objective weights in one place.
//
// Order of importance, from most to least:
// 1. Empty places. They come first in a separate stage: the solver finds the
//    smallest possible number of empty places before anything else, so no
//    weight is needed for them.
// 2. Fairness. Multiplied by the fairness slider (0 to 10).
// 3. Wishes for days off, then overtime above a person's target hours.
export const WEIGHTS = {
  /** Cost per percentage point of spread in "hours worked as a share of target hours". */
  fairHours: 1,
  /** Cost per night shift (per full time week) of spread between people. */
  fairNights: 10,
  /** Cost per weekend shift (per full time week) of spread between people. */
  fairWeekends: 10,
  /** Cost of one shift on a day the person wished to have free. */
  preference: 2,
  /** Cost of one hour above a person's target hours. */
  overtime: 0.1,
};

/** Night and weekend counts are scaled to a full time week of this many hours. */
export const FULL_TIME_HOURS = 40;
