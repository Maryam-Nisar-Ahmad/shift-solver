// Editable inputs: example picker, people table, shifts table, rules panel.
// Every change writes straight into the problem object and calls onChange.

import { DAY_NAMES, DAY_SHORT, type Person, type Problem, type Shift } from "../model/types";
import type { Preset } from "../presets";
import { clear, h } from "./dom";

export function renderPresets(
  container: HTMLElement,
  presets: Preset[],
  activeId: string | null,
  onPick: (preset: Preset) => void,
): void {
  clear(container);
  for (const preset of presets) {
    const places = preset.problem.shifts.reduce((t, s) => t + s.required, 0);
    container.append(
      h(
        "button",
        {
          type: "button",
          class: "preset",
          "aria-pressed": String(preset.id === activeId),
          "data-preset": preset.id,
          onclick: () => onPick(preset),
        },
        h("span", { class: "title" }, preset.title),
        h(
          "span",
          { class: "meta" },
          `${preset.problem.people.length} people, ${preset.problem.shifts.length} shifts, ${places} places`,
        ),
      ),
    );
  }
}

function dayBoxes(selected: number[], label: string, onToggle: (day: number, on: boolean) => void): HTMLElement {
  const box = h("div", { class: "days", role: "group", "aria-label": label });
  DAY_SHORT.forEach((d, day) => {
    const input = h("input", {
      type: "checkbox",
      "aria-label": `${label}: ${DAY_NAMES[day]}`,
      onchange: (e: Event) => onToggle(day, (e.target as HTMLInputElement).checked),
    });
    input.checked = selected.includes(day);
    box.append(h("label", {}, d.slice(0, 2), input));
  });
  return box;
}

function numberOrNaN(text: string): number {
  return text.trim() === "" ? NaN : Number(text);
}

export function renderPeople(table: HTMLTableElement, summary: HTMLElement, problem: Problem, onChange: () => void): void {
  clear(table);
  summary.textContent = `People (${problem.people.length})`;
  table.append(
    h(
      "thead",
      {},
      h(
        "tr",
        {},
        h("th", { scope: "col" }, "Name"),
        h("th", { scope: "col" }, "Skills"),
        h("th", { scope: "col" }, "Max hours"),
        h("th", { scope: "col" }, "Target hours"),
        h("th", { scope: "col" }, "Not available"),
        h("th", { scope: "col" }, "Wished day off"),
        h("th", { scope: "col" }, h("span", { class: "visually-hidden" }, "Remove")),
      ),
    ),
  );
  const body = h("tbody");
  problem.people.forEach((person: Person, i) => {
    const label = person.name || `Person ${i + 1}`;
    const name = h("input", { type: "text", value: person.name, "aria-label": `Name of person ${i + 1}` });
    name.addEventListener("change", () => {
      person.name = name.value;
      onChange();
    });
    const skills = h("input", { type: "text", value: person.skills.join(", "), "aria-label": `${label}: skills` });
    skills.addEventListener("change", () => {
      person.skills = skills.value
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
      onChange();
    });
    const max = h("input", { type: "number", min: 0, max: 80, step: 1, value: person.maxHoursPerWeek, "aria-label": `${label}: max hours per week` });
    max.addEventListener("change", () => {
      person.maxHoursPerWeek = numberOrNaN(max.value);
      target.placeholder = max.value;
      onChange();
    });
    const target = h("input", {
      type: "number",
      min: 0,
      max: 80,
      step: 1,
      value: person.targetHours ?? "",
      placeholder: String(person.maxHoursPerWeek),
      "aria-label": `${label}: target hours`,
    });
    target.addEventListener("change", () => {
      const v = target.value.trim();
      if (v === "") delete person.targetHours;
      else person.targetHours = Number(v);
      onChange();
    });
    const away = dayBoxes(person.unavailableDays, `${label} not available`, (day, on) => {
      person.unavailableDays = on
        ? [...new Set([...person.unavailableDays, day])].sort()
        : person.unavailableDays.filter((d) => d !== day);
      onChange();
    });
    const wish = dayBoxes(person.preferredDaysOff ?? [], `${label} wished day off`, (day, on) => {
      const list = person.preferredDaysOff ?? [];
      person.preferredDaysOff = on ? [...new Set([...list, day])].sort() : list.filter((d) => d !== day);
      onChange();
    });
    const remove = h("button", {
      type: "button",
      class: "btn small",
      "aria-label": `Remove ${label}`,
      onclick: () => {
        problem.people.splice(i, 1);
        renderPeople(table, summary, problem, onChange);
        onChange();
      },
    }, "Remove");
    body.append(
      h("tr", {}, h("td", {}, name), h("td", {}, skills), h("td", {}, max), h("td", {}, target), h("td", {}, away), h("td", {}, wish), h("td", {}, remove)),
    );
  });
  table.append(body);
}

export function renderShifts(table: HTMLTableElement, summary: HTMLElement, problem: Problem, onChange: () => void): void {
  clear(table);
  summary.textContent = `Shifts (${problem.shifts.length})`;
  table.append(
    h(
      "thead",
      {},
      h(
        "tr",
        {},
        h("th", { scope: "col" }, "Name"),
        h("th", { scope: "col" }, "Day"),
        h("th", { scope: "col" }, "Start"),
        h("th", { scope: "col" }, "End"),
        h("th", { scope: "col" }, "People needed"),
        h("th", { scope: "col" }, "Skill needed"),
        h("th", { scope: "col" }, h("span", { class: "visually-hidden" }, "Remove")),
      ),
    ),
  );
  const body = h("tbody");
  problem.shifts.forEach((shift: Shift, i) => {
    const label = `${DAY_NAMES[shift.day] ?? ""} ${shift.name}`.trim() || `Shift ${i + 1}`;
    const name = h("input", { type: "text", value: shift.name, "aria-label": `Name of shift ${i + 1}` });
    name.addEventListener("change", () => {
      shift.name = name.value;
      onChange();
    });
    const day = h("select", { "aria-label": `${label}: day` });
    DAY_NAMES.forEach((d, idx) => {
      const opt = h("option", { value: idx }, d);
      if (idx === shift.day) opt.selected = true;
      day.append(opt);
    });
    day.addEventListener("change", () => {
      shift.day = Number(day.value);
      onChange();
    });
    const timeInput = (value: string, which: "start" | "end") => {
      const input = h("input", {
        type: "text",
        class: "time",
        inputmode: "numeric",
        value,
        placeholder: "08:00",
        "aria-label": `${label}: ${which} time`,
      });
      input.addEventListener("change", () => {
        shift[which] = input.value.trim();
        onChange();
      });
      return input;
    };
    const required = h("input", { type: "number", min: 1, max: 50, step: 1, value: shift.required, "aria-label": `${label}: people needed` });
    required.addEventListener("change", () => {
      shift.required = numberOrNaN(required.value);
      onChange();
    });
    const skill = h("input", { type: "text", value: shift.skill ?? "", placeholder: "anyone", "aria-label": `${label}: skill needed` });
    skill.addEventListener("change", () => {
      const v = skill.value.trim();
      if (v) shift.skill = v;
      else delete shift.skill;
      onChange();
    });
    const remove = h("button", {
      type: "button",
      class: "btn small",
      "aria-label": `Remove ${label}`,
      onclick: () => {
        problem.shifts.splice(i, 1);
        renderShifts(table, summary, problem, onChange);
        onChange();
      },
    }, "Remove");
    body.append(
      h(
        "tr",
        {},
        h("td", {}, name),
        h("td", {}, day),
        h("td", {}, timeInput(shift.start, "start")),
        h("td", {}, timeInput(shift.end, "end")),
        h("td", {}, required),
        h("td", {}, skill),
        h("td", {}, remove),
      ),
    );
  });
  table.append(body);
}

/** A rule with an on/off switch and a number. */
function switchedNumber(
  id: string,
  title: string,
  value: number | null,
  fallback: number,
  unit: string,
  hint: string,
  onSet: (v: number | null) => void,
): HTMLElement {
  const toggle = h("input", { type: "checkbox", id: `${id}-on` });
  toggle.checked = value !== null;
  const input = h("input", { type: "number", id, min: 0, step: 1, value: value ?? fallback, "aria-label": title });
  input.disabled = value === null;
  const update = () => {
    input.disabled = !toggle.checked;
    onSet(toggle.checked ? numberOrNaN(input.value) : null);
  };
  toggle.addEventListener("change", update);
  input.addEventListener("change", update);
  return h(
    "div",
    { class: "rule" },
    h("label", { class: "name", for: `${id}-on` }, toggle, title),
    h("div", { class: "row" }, input, h("span", { class: "muted" }, unit)),
    h("p", { class: "hint" }, hint),
  );
}

export function renderRules(container: HTMLElement, problem: Problem, onChange: () => void): void {
  clear(container);
  const r = problem.rules;
  container.append(
    switchedNumber("rule-day", "Max hours per day", r.maxHoursPerDay, 10, "hours", "Counted on the day a shift starts.", (v) => {
      r.maxHoursPerDay = v;
      onChange();
    }),
  );

  const rest = h("input", { type: "number", id: "rule-rest", min: 0, max: 24, step: 1, value: r.minRestHours });
  rest.addEventListener("change", () => {
    r.minRestHours = numberOrNaN(rest.value);
    onChange();
  });
  container.append(
    h(
      "div",
      { class: "rule" },
      h("label", { class: "name", for: "rule-rest" }, "Minimum rest between shifts"),
      h("div", { class: "row" }, rest, h("span", { class: "muted" }, "hours")),
      h(
        "p",
        { class: "hint" },
        "German working time law (Arbeitszeitgesetz) asks for 11 hours of rest after the end of a work day. 0 switches this rule off.",
      ),
    ),
  );

  container.append(
    switchedNumber("rule-row", "Max days in a row", r.maxDaysInRow, 5, "days", "Inside this one week.", (v) => {
      r.maxDaysInRow = v;
      onChange();
    }),
  );

  const one = h("input", { type: "checkbox", id: "rule-one" });
  one.checked = r.oneShiftPerDay;
  one.addEventListener("change", () => {
    r.oneShiftPerDay = one.checked;
    onChange();
  });
  container.append(
    h(
      "div",
      { class: "rule" },
      h("label", { class: "name", for: "rule-one" }, one, "At most one shift per day"),
      h("p", { class: "hint" }, "Nobody starts two shifts on the same day. Two shifts at the same time are never allowed."),
    ),
  );

  container.append(
    switchedNumber("rule-off", "Days off each week, at least", r.minDaysOff, 2, "days", "Every person gets this many free days.", (v) => {
      r.minDaysOff = v;
      onChange();
    }),
  );

  const fair = h("input", { type: "range", id: "rule-fair", min: 0, max: 10, step: 1, value: r.fairnessWeight });
  const out = h("output", { for: "rule-fair" }, String(r.fairnessWeight));
  fair.addEventListener("input", () => {
    out.textContent = fair.value;
  });
  fair.addEventListener("change", () => {
    r.fairnessWeight = Number(fair.value);
    onChange();
  });
  container.append(
    h(
      "div",
      { class: "rule" },
      h("label", { class: "name", for: "rule-fair" }, "How much to care about fairness: ", out),
      h("div", { class: "row" }, fair),
      h(
        "p",
        { class: "hint" },
        "0 means do not care, 10 means care a lot. Fairness means even hours (as a share of target hours) and even night and weekend shifts.",
      ),
    ),
  );
}
