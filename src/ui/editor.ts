// Step 1 and step 2: example cards, people cards, shift types and rules.
// Every change writes straight into the problem object and calls onChange.

import { DAY_NAMES, DAY_SHORT, type Person, type Problem, type Shift } from "../model/types";
import type { Preset } from "../presets";
import { clear, h } from "./dom";
import { icon } from "./icons";
import { KIND_ICON, KIND_TEXT, avatarClass, initials, shiftKind } from "./shiftStyle";

const PRESET_LOOK: Record<string, { icon: string; color: string; special: string }> = {
  cafe: { icon: "coffee", color: "c-coral", special: "Baristas at the bar, busy weekends." },
  ward: { icon: "hospital", color: "c-teal", special: "Around the clock, nights need training." },
  "ward-short": { icon: "alert", color: "c-amber", special: "Two night nurses away. Not everything fits." },
  callcenter: { icon: "headset", color: "c-indigo", special: "Overlapping shifts and an expert desk." },
};

export function presetLook(id: string | null) {
  return (id && PRESET_LOOK[id]) || { icon: "users", color: "c-indigo", special: "" };
}

export function avatar(name: string, small = false): HTMLElement {
  return h("span", { class: `avatar ${avatarClass(name)}${small ? " sm" : ""}`, "aria-hidden": "true" }, initials(name));
}

export function renderPresets(
  container: HTMLElement,
  presets: Preset[],
  activeId: string | null,
  onPick: (preset: Preset) => void,
): void {
  clear(container);
  for (const preset of presets) {
    const look = presetLook(preset.id);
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
        h("span", { class: `circle ${look.color}` }, icon(look.icon)),
        h("span", { class: "title" }, preset.title),
        h("span", { class: "meta" }, `${preset.problem.people.length} people, ${places} places to fill`),
        h("span", { class: "special" }, look.special),
        h("span", { class: "check", "aria-hidden": "true" }, icon("check")),
      ),
    );
  }
}

function numberOrNaN(text: string): number {
  return text.trim() === "" ? NaN : Number(text);
}

/** Seven day buttons that can be switched on and off. */
function dayChips(selected: number[], kind: "away" | "wish", who: string, onToggle: (day: number, on: boolean) => void): HTMLElement {
  const label = kind === "away" ? `${who}: not available` : `${who}: would like the day off`;
  const box = h("div", { class: "chips days", role: "group", "aria-label": label });
  DAY_SHORT.forEach((d, day) => {
    const on = selected.includes(day);
    const btn = h(
      "button",
      {
        type: "button",
        class: `chip-toggle day ${kind}`,
        "aria-pressed": String(on),
        "aria-label": `${DAY_NAMES[day]}, ${kind === "away" ? "not available" : "wished day off"}`,
      },
      d.slice(0, 2),
    );
    btn.addEventListener("click", () => {
      const now = btn.getAttribute("aria-pressed") !== "true";
      btn.setAttribute("aria-pressed", String(now));
      onToggle(day, now);
    });
    box.append(btn);
  });
  return box;
}

export function renderPeople(list: HTMLElement, summary: HTMLElement, problem: Problem, onChange: () => void): void {
  clear(list);
  const rerender = () => renderPeople(list, summary, problem, onChange);
  // Summary with a few avatars.
  const preview = h("span", { class: "preview" });
  for (const p of problem.people.slice(0, 6)) preview.append(avatar(p.name || "?", true));
  if (problem.people.length > 6) preview.append(h("span", { class: "more-count" }, `+${problem.people.length - 6}`));
  summary.replaceChildren(
    h("span", { class: "circle c-indigo", style: "width: 38px; height: 38px; border-radius: 12px" }, icon("users")),
    `People (${problem.people.length})`,
    preview,
    h("span", { class: "chev" }, icon("chevron")),
  );

  const skills = [...new Set([...problem.shifts.flatMap((s) => (s.skill ? [s.skill] : [])), ...problem.people.flatMap((p) => p.skills)])].sort();

  problem.people.forEach((person: Person, i) => {
    const who = person.name || `Person ${i + 1}`;
    const name = h("input", { type: "text", value: person.name, "aria-label": `Name of person ${i + 1}` });
    const av = avatar(who);
    name.addEventListener("change", () => {
      person.name = name.value;
      av.replaceWith(avatar(name.value || "?"));
      onChange();
    });
    const max = h("input", { type: "number", min: 0, max: 80, step: 1, value: person.maxHoursPerWeek, "aria-label": `${who}: max hours per week` });
    const target = h("input", {
      type: "number",
      min: 0,
      max: 80,
      step: 1,
      value: person.targetHours ?? "",
      placeholder: String(person.maxHoursPerWeek),
      "aria-label": `${who}: target hours`,
    });
    max.addEventListener("change", () => {
      person.maxHoursPerWeek = numberOrNaN(max.value);
      target.placeholder = max.value;
      onChange();
    });
    target.addEventListener("change", () => {
      const v = target.value.trim();
      if (v === "") delete person.targetHours;
      else person.targetHours = Number(v);
      onChange();
    });

    const skillBox = h("div", { class: "chips", role: "group", "aria-label": `${who}: skills` });
    if (skills.length === 0) skillBox.append(h("span", { class: "small muted" }, "No shift needs a skill."));
    for (const skill of skills) {
      const on = person.skills.includes(skill);
      const chip = h("button", { type: "button", class: "chip-toggle", "aria-pressed": String(on) }, on ? icon("check") : null, skill);
      chip.addEventListener("click", () => {
        const now = !person.skills.includes(skill);
        person.skills = now ? [...person.skills, skill] : person.skills.filter((s) => s !== skill);
        chip.setAttribute("aria-pressed", String(now));
        chip.replaceChildren(...(now ? [icon("check"), skill] : [skill]));
        onChange();
      });
      skillBox.append(chip);
    }

    const away = dayChips(person.unavailableDays, "away", who, (day, on) => {
      person.unavailableDays = on ? [...new Set([...person.unavailableDays, day])].sort() : person.unavailableDays.filter((d) => d !== day);
      onChange();
    });
    const wish = dayChips(person.preferredDaysOff ?? [], "wish", who, (day, on) => {
      const cur = person.preferredDaysOff ?? [];
      person.preferredDaysOff = on ? [...new Set([...cur, day])].sort() : cur.filter((d) => d !== day);
      onChange();
    });
    const remove = h(
      "button",
      {
        type: "button",
        class: "btn ghost icon-only remove",
        "aria-label": `Remove ${who}`,
        onclick: () => {
          problem.people.splice(i, 1);
          rerender();
          onChange();
        },
      },
      icon("trash"),
    );

    list.append(
      h(
        "div",
        { class: "person-card" },
        h("div", { class: "person-head" }, av, name, remove),
        h(
          "div",
          { class: "field-row" },
          h("label", { class: "field" }, "Max hours", max),
          h("label", { class: "field" }, "Target hours", target),
        ),
        h("div", {}, h("div", { class: "group-label" }, "Skills"), skillBox),
        h("div", {}, h("div", { class: "group-label" }, "Not available"), away),
        h("div", {}, h("div", { class: "group-label" }, "Would like off"), wish),
      ),
    );
  });
}

// ---------- Shift types ----------

interface ShiftGroup {
  key: string;
  name: string;
  start: string;
  end: string;
  skill: string;
  byDay: Map<number, Shift>;
}

function groupShifts(problem: Problem): ShiftGroup[] {
  const groups = new Map<string, ShiftGroup>();
  for (const s of problem.shifts) {
    const key = `${s.name}|${s.start}|${s.end}|${s.skill ?? ""}`;
    let g = groups.get(key);
    if (!g) {
      g = { key, name: s.name, start: s.start, end: s.end, skill: s.skill ?? "", byDay: new Map() };
      groups.set(key, g);
    }
    // Two shifts of one kind on one day stay separate in the data; the editor shows the first.
    if (!g.byDay.has(s.day)) g.byDay.set(s.day, s);
  }
  return [...groups.values()];
}

function newShiftId(problem: Problem, name: string, day: number): string {
  const base = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "shift"}-${DAY_SHORT[day].toLowerCase()}`;
  let id = base;
  for (let i = 2; problem.shifts.some((s) => s.id === id); i++) id = `${base}-${i}`;
  return id;
}

export function renderShifts(container: HTMLElement, summary: HTMLElement, problem: Problem, onChange: () => void): void {
  clear(container);
  const rerender = () => renderShifts(container, summary, problem, onChange);
  const groups = groupShifts(problem);
  const counts = { early: 0, late: 0, night: 0 };
  for (const s of problem.shifts) counts[shiftKind(s)]++;
  const preview = h("span", { class: "preview", style: "gap: 6px" });
  for (const k of ["early", "late", "night"] as const) {
    if (counts[k]) preview.append(h("span", { class: `kind-badge kind-${k}`, style: "min-height: 30px" }, icon(KIND_ICON[k]), String(counts[k])));
  }
  summary.replaceChildren(
    h("span", { class: "circle c-teal", style: "width: 38px; height: 38px; border-radius: 12px" }, icon("calendar")),
    `Shifts (${problem.shifts.length})`,
    preview,
    h("span", { class: "chev" }, icon("chevron")),
  );

  for (const g of groups) {
    const shifts = [...g.byDay.values()];
    const sample = shifts[0];
    const kind = shiftKind(sample);
    const label = g.name || "Shift";
    const setAll = (fn: (s: Shift) => void) => {
      for (const s of problem.shifts) {
        if (`${s.name}|${s.start}|${s.end}|${s.skill ?? ""}` === g.key) fn(s);
      }
      rerender();
      onChange();
    };
    const name = h("input", { type: "text", class: "name", value: g.name, "aria-label": `${label}: name` });
    name.addEventListener("change", () => setAll((s) => (s.name = name.value)));
    const start = h("input", { type: "text", class: "time", inputmode: "numeric", value: g.start, placeholder: "08:00", "aria-label": `${label}: start time` });
    start.addEventListener("change", () => setAll((s) => (s.start = start.value.trim())));
    const end = h("input", { type: "text", class: "time", inputmode: "numeric", value: g.end, placeholder: "16:00", "aria-label": `${label}: end time` });
    end.addEventListener("change", () => setAll((s) => (s.end = end.value.trim())));
    const skill = h("input", { type: "text", class: "skill", value: g.skill, placeholder: "anyone", "aria-label": `${label}: skill needed` });
    skill.addEventListener("change", () =>
      setAll((s) => {
        const v = skill.value.trim();
        if (v) s.skill = v;
        else delete s.skill;
      }),
    );

    const week = h("div", { class: "week-need" });
    DAY_SHORT.forEach((d, day) => {
      const shift = g.byDay.get(day);
      const input = h("input", {
        type: "number",
        min: 0,
        max: 50,
        step: 1,
        value: shift ? shift.required : "",
        placeholder: "0",
        "aria-label": `${DAY_NAMES[day]} ${label}: people needed`,
      });
      input.addEventListener("change", () => {
        const text = input.value.trim();
        const value = Number(text);
        const current = g.byDay.get(day);
        if (text === "" || value === 0) {
          if (current) problem.shifts.splice(problem.shifts.indexOf(current), 1);
        } else if (current) {
          current.required = value;
        } else {
          const s: Shift = { id: newShiftId(problem, g.name, day), name: g.name, day, start: g.start, end: g.end, required: value };
          if (g.skill) s.skill = g.skill;
          problem.shifts.push(s);
        }
        rerender();
        onChange();
      });
      week.append(h("label", {}, d.slice(0, 2), input));
    });

    const remove = h(
      "button",
      {
        type: "button",
        class: "btn ghost remove",
        "aria-label": `Remove the ${label} shift on all days`,
        onclick: () => {
          problem.shifts = problem.shifts.filter((s) => `${s.name}|${s.start}|${s.end}|${s.skill ?? ""}` !== g.key);
          rerender();
          onChange();
        },
      },
      icon("trash"),
      "Remove",
    );

    container.append(
      h(
        "div",
        { class: `shift-type kind-${kind}` },
        h(
          "div",
          { class: "top" },
          h("span", { class: "kind-badge" }, icon(KIND_ICON[kind]), KIND_TEXT[kind]),
          h("label", { class: "field" }, "Name", name),
          h("label", { class: "field" }, "Start", start),
          h("label", { class: "field" }, "End", end),
          h("label", { class: "field" }, "Skill needed", skill),
          remove,
        ),
        h("div", {}, h("div", { class: "group-label" }, "People needed each day"), week),
      ),
    );
  }
}

/** Adds a new shift type, Monday to Friday, one person each. */
export function addShiftType(problem: Problem): void {
  let name = "New shift";
  for (let i = 2; problem.shifts.some((s) => s.name === name); i++) name = `New shift ${i}`;
  for (let day = 0; day < 5; day++) {
    problem.shifts.push({ id: newShiftId(problem, name, day), name, day, start: "08:00", end: "16:00", required: 1 });
  }
}

// ---------- Rules ----------

function ruleCard(iconName: string, color: string, title: string, id: string, hint: string, control: HTMLElement | null, extra?: HTMLElement): HTMLElement {
  return h(
    "div",
    { class: "rule lift" },
    h("div", { class: "name" }, h("span", { class: `circle ${color}` }, icon(iconName)), h("label", { for: id }, title), control),
    extra ?? null,
    h("p", { class: "hint" }, hint),
  );
}

function switchInput(id: string, checked: boolean, label: string): { wrap: HTMLElement; input: HTMLInputElement } {
  const input = h("input", { type: "checkbox", id, "aria-label": label });
  input.checked = checked;
  return { wrap: h("span", { class: "switch" }, input, h("span", { class: "track" })), input };
}

/** A rule with an on/off switch and a number. */
function switchedNumber(
  id: string,
  iconName: string,
  color: string,
  title: string,
  value: number | null,
  fallback: number,
  unit: string,
  hint: string,
  onSet: (v: number | null) => void,
): HTMLElement {
  const sw = switchInput(`${id}-on`, value !== null, `${title}: on or off`);
  const input = h("input", { type: "number", id, min: 0, step: 1, value: value ?? fallback, "aria-label": title });
  input.disabled = value === null;
  const update = () => {
    input.disabled = !sw.input.checked;
    onSet(sw.input.checked ? numberOrNaN(input.value) : null);
  };
  sw.input.addEventListener("change", update);
  input.addEventListener("change", update);
  return ruleCard(iconName, color, title, id, hint, sw.wrap, h("div", { class: "row" }, input, h("span", { class: "muted" }, unit)));
}

export function renderRules(container: HTMLElement, problem: Problem, onChange: () => void): void {
  clear(container);
  const r = problem.rules;
  container.append(
    switchedNumber("rule-day", "clock", "c-indigo", "Max hours per day", r.maxHoursPerDay, 10, "hours", "Counted on the day a shift starts.", (v) => {
      r.maxHoursPerDay = v;
      onChange();
    }),
  );

  // Rest: off means 0 hours.
  let lastRest = r.minRestHours > 0 ? r.minRestHours : 11;
  container.append(
    switchedNumber(
      "rule-rest",
      "bed",
      "c-night",
      "Rest between shifts",
      r.minRestHours > 0 ? r.minRestHours : null,
      lastRest,
      "hours",
      "German working time law asks for 11 hours of rest after a work day.",
      (v) => {
        if (v !== null) lastRest = v;
        r.minRestHours = v === null ? 0 : v;
        onChange();
      },
    ),
  );

  container.append(
    switchedNumber("rule-row", "repeat", "c-coral", "Max days in a row", r.maxDaysInRow, 5, "days", "Inside this one week.", (v) => {
      r.maxDaysInRow = v;
      onChange();
    }),
  );

  const one = switchInput("rule-one", r.oneShiftPerDay, "At most one shift per day: on or off");
  one.input.addEventListener("change", () => {
    r.oneShiftPerDay = one.input.checked;
    onChange();
  });
  container.append(
    ruleCard("one", "c-teal", "One shift per day", "rule-one", "Nobody starts two shifts on the same day. Two shifts at the same time are never allowed.", one.wrap),
  );

  container.append(
    switchedNumber("rule-off", "palm", "c-green", "Days off, at least", r.minDaysOff, 2, "days", "Every person gets this many free days in the week.", (v) => {
      r.minDaysOff = v;
      onChange();
    }),
  );

  const fair = h("input", { type: "range", id: "rule-fair", min: 0, max: 10, step: 1, value: r.fairnessWeight, "aria-describedby": "rule-fair-hint" });
  const out = h("output", { for: "rule-fair", class: "badge", style: "font-size: 0.9rem; padding: 4px 12px; margin-left: auto" }, String(r.fairnessWeight));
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
      { class: "rule lift" },
      h("div", { class: "name" }, h("span", { class: "circle c-amber" }, icon("scale")), h("label", { for: "rule-fair" }, "Fairness"), out),
      fair,
      h("div", { class: "range-ends" }, h("span", {}, "0: do not care"), h("span", {}, "10: care a lot")),
      h("p", { class: "hint", id: "rule-fair-hint" }, "Even hours (as a share of target hours) and even night and weekend shifts."),
    ),
  );
}
