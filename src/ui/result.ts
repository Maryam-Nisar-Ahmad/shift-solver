// Shows a solve result: status, roster grid, legend, hours per person,
// rule check list, and the "why not" panel with checked suggestions.

import { checkRules, type CheckReport } from "../model/checkRules";
import { targetOf } from "../model/eligibility";
import type { SolveReport } from "../model/report";
import { personStats } from "../model/stats";
import type { Change } from "../model/suggest";
import { DAY_NAMES, DAY_SHORT, type Problem } from "../model/types";
import { clear, fmt, h, reducedMotion, s } from "./dom";
import { chipStyle, shiftStyles } from "./shiftStyle";

export interface ResultHandlers {
  onApply: (change: Change) => void;
  onCsv: () => void;
  onShare: () => void;
}

export function statusLines(report: SolveReport, timeLimit: number): { empty: string; fairness: string; good: boolean } {
  const { solution } = report;
  if (solution.quality === "failed") {
    return { empty: "No plan was found in the time limit.", fairness: "Try a smaller team or fewer rules.", good: false };
  }
  const n = solution.emptyPlaces;
  let empty: string;
  if (n === 0) empty = "Empty places: none, every shift is full.";
  else if (solution.emptyProven) empty = `Empty places: ${n}, the minimum possible with these rules.`;
  else empty = `Empty places: ${n}. The solver could not prove that fewer is impossible.`;

  const gap = solution.gap === null ? null : fmt(solution.gap * 100, 1);
  let fairness: string;
  if (solution.quality === "optimal") fairness = "Fairness: the best possible plan, proven.";
  else if (solution.quality === "within-gap") fairness = `Fairness: proven within ${gap} percent of the best possible plan.`;
  else if (gap !== null)
    fairness = `Fairness: best found in the ${timeLimit} second time limit, may not be optimal (it may be up to ${gap} percent from the best).`;
  else fairness = `Fairness: best found in the ${timeLimit} second time limit, may not be optimal.`;
  return { empty, fairness, good: n === 0 && solution.quality !== "time-limit" };
}

function rosterGrid(problem: Problem, report: SolveReport): HTMLElement {
  const styles = shiftStyles(problem);
  const animate = !reducedMotion();
  const table = h("table", { class: "roster" });
  const head = h("tr", {}, h("th", { class: "person", scope: "col" }, "Person"));
  DAY_SHORT.forEach((d, i) => head.append(h("th", { scope: "col", class: i >= 5 ? "weekend" : "" }, h("abbr", { title: DAY_NAMES[i] }, d))));
  table.append(h("thead", {}, head));
  const body = h("tbody");
  let n = 0;
  const chip = (cls: string, style: string, code: string, text: string, title: string) => {
    const el = h("span", { class: `chip ${cls}`, style, title }, h("b", {}, code), " ", text);
    if (animate) {
      el.classList.add("pop");
      el.style.animationDelay = `${Math.min(n * 12, 700)}ms`;
    }
    n++;
    return el;
  };
  for (const person of problem.people) {
    const row = h("tr", {}, h("th", { scope: "row" }, person.name));
    for (let d = 0; d < 7; d++) {
      const cell = h("td", { class: d >= 5 ? "weekend" : "" });
      for (const shift of problem.shifts) {
        if (shift.day !== d || !report.solution.roster[shift.id]?.includes(person.id)) continue;
        const st = styles.get(shift.name)!;
        cell.append(
          chip(st.night ? "night" : "", chipStyle(st), st.code, shift.start, `${person.name}: ${DAY_NAMES[d]} ${shift.name}, ${st.times}`),
        );
      }
      if (person.unavailableDays.includes(d) && !cell.childElementCount) {
        cell.append(h("span", { class: "small muted", title: `${person.name} is not available on ${DAY_NAMES[d]}` }, "away"));
      }
      row.append(cell);
    }
    body.append(row);
  }
  if (report.solution.emptyPlaces > 0) {
    const row = h("tr", {}, h("th", { scope: "row" }, "Empty places"));
    for (let d = 0; d < 7; d++) {
      const cell = h("td", { class: d >= 5 ? "weekend" : "" });
      for (const shift of problem.shifts) {
        const missing = shift.required - (report.solution.roster[shift.id]?.length ?? 0);
        if (shift.day !== d || missing <= 0) continue;
        const st = styles.get(shift.name)!;
        cell.append(chip("empty", "", st.code, `${missing} missing`, `${DAY_NAMES[d]} ${shift.name}: ${missing} missing`));
      }
      row.append(cell);
    }
    body.append(row);
  }
  table.append(body);

  const legend = h("ul", { class: "legend", "aria-label": "Legend" });
  for (const st of styles.values()) {
    legend.append(
      h(
        "li",
        {},
        h("span", { class: `chip${st.night ? " night" : ""}`, style: chipStyle(st) }, h("b", {}, st.code)),
        `${st.name}, ${st.times}${st.night ? " (night, striped)" : ""}`,
      ),
    );
  }
  if (report.solution.emptyPlaces > 0) {
    legend.append(h("li", {}, h("span", { class: "chip empty" }, h("b", {}, "!")), "Empty place"));
  }
  return h(
    "div",
    {},
    h("div", { class: "roster-scroll", tabindex: 0, role: "region", "aria-label": "Roster, scrolls sideways" }, table),
    legend,
  );
}

function hoursTable(problem: Problem, report: SolveReport): HTMLElement {
  const stats = personStats(problem, report.solution.roster);
  const scale = Math.max(1, ...problem.people.map((p) => p.maxHoursPerWeek), ...stats.map((st) => st.hours));
  const table = h("table", { class: "hours" });
  table.append(
    h(
      "thead",
      {},
      h(
        "tr",
        {},
        h("th", { scope: "col" }, "Person"),
        h("th", { scope: "col" }, "Hours (bar), target (line)"),
        h("th", { scope: "col" }, "Hours"),
        h("th", { scope: "col" }, "Nights"),
        h("th", { scope: "col" }, "Weekend shifts"),
      ),
    ),
  );
  const body = h("tbody");
  problem.people.forEach((person, i) => {
    const st = stats[i];
    const target = targetOf(person);
    const w = (100 * st.hours) / scale;
    const tx = (100 * target) / scale;
    const svg = s(
      "svg",
      { viewBox: "0 0 100 18", preserveAspectRatio: "none", "aria-hidden": "true" },
      s("rect", { class: "bar-track", x: 0, y: 3, width: 100, height: 12, rx: 3 }),
      s("rect", { class: "bar-fill", x: 0, y: 3, width: Math.max(0, w), height: 12, rx: 3 }),
      s("line", { class: "bar-target", x1: tx, x2: tx, y1: 0, y2: 18, "vector-effect": "non-scaling-stroke" }),
      s("title", {}, `${person.name}: ${fmt(st.hours)} of ${fmt(target)} target hours`),
    );
    body.append(
      h(
        "tr",
        {},
        h("th", { scope: "row" }, person.name),
        h("td", { class: "bar" }, svg),
        h("td", { class: "num" }, `${fmt(st.hours)} of ${fmt(target)}`),
        h("td", { class: "num" }, st.nights),
        h("td", { class: "num" }, st.weekends),
      ),
    );
  });
  table.append(body);
  return h("div", { class: "table-scroll" }, table);
}

function checkList(report: CheckReport): HTMLElement {
  const list = h("ul", { class: "checks" });
  for (const r of report.results) {
    const state = !r.active ? "off" : r.ok ? "ok" : "fail";
    const icon = state === "ok" ? "✓" : state === "fail" ? "✕" : "·";
    const text = state === "ok" ? `Passed, ${r.checks} checks` : state === "fail" ? `Not met, ${r.problems.length}` : "Switched off";
    const item = h("li", { class: state }, h("span", { class: "icon", "aria-hidden": "true" }, icon));
    const main = h("div", {}, r.label);
    if (state === "fail") {
      const ul = h("ul");
      for (const p of r.problems.slice(0, 6)) ul.append(h("li", {}, p));
      if (r.problems.length > 6) ul.append(h("li", {}, `and ${r.problems.length - 6} more.`));
      main.append(ul);
    }
    item.append(main, h("span", { class: "state" }, text));
    list.append(item);
  }
  return list;
}

function whyNot(report: SolveReport, handlers: ResultHandlers): HTMLElement | null {
  if (report.solution.emptyPlaces === 0) return null;
  const box = h("div", { class: "card why", id: "why" });
  box.append(h("h3", {}, "Why not 100 percent?"));
  box.append(
    h(
      "p",
      { class: "muted" },
      report.solution.emptyProven
        ? `The optimizer proved that with these rules at least ${report.solution.emptyPlaces} ${report.solution.emptyPlaces === 1 ? "place stays" : "places stay"} empty. Here is what the data says about each short shift.`
        : "Some places stay empty. Here is what the data says about each short shift.",
    ),
  );
  for (const e of report.explanations) {
    box.append(h("div", { class: "shortage" }, ...e.sentences.map((t, i) => (i === 0 ? h("p", {}, h("strong", {}, t)) : h("p", { class: "small" }, t)))));
  }
  box.append(h("h3", { style: "margin-top: 12px" }, "What would help"));
  if (report.suggestions.length === 0) {
    box.append(
      h(
        "p",
        { class: "muted" },
        report.ideasChecked > 0
          ? `${report.ideasChecked} small changes were tried by solving again. None of them fills an empty place on its own.`
          : "No small rule change was found to try. Adding people or skills would help.",
      ),
    );
  } else {
    box.append(
      h(
        "p",
        { class: "small muted" },
        `${report.ideasChecked} small changes were tried by solving again. These ones really help:`,
      ),
    );
    const list = h("ul", { class: "suggestions" });
    for (const sug of report.suggestions) {
      const filled = sug.emptyBefore - sug.emptyAfter;
      list.append(
        h(
          "li",
          {},
          h(
            "span",
            {},
            h("strong", {}, sug.label),
            h("br"),
            h(
              "span",
              { class: "small muted" },
              `Fills ${filled} of ${sug.emptyBefore} empty ${sug.emptyBefore === 1 ? "place" : "places"} (${sug.emptyAfter} left), checked by solving again.`,
            ),
          ),
          h("button", { type: "button", class: "btn small", onclick: () => handlers.onApply(sug.change) }, "Apply and solve again"),
        ),
      );
    }
    box.append(list);
  }
  return box;
}

export function renderResult(
  container: HTMLElement,
  problem: Problem,
  report: SolveReport,
  timeLimit: number,
  wallMs: number,
  handlers: ResultHandlers,
): CheckReport {
  clear(container);
  const check = checkRules(problem, report.solution.roster);
  const lines = statusLines(report, timeLimit);
  const passed = check.results.filter((r) => r.active && r.ok).length;
  const active = check.results.filter((r) => r.active).length;
  container.append(
    h(
      "div",
      { class: `card status-card${lines.good ? "" : " warn"}`, id: "status-card" },
      h("div", { class: "big", id: "status-empty" }, lines.empty),
      h("div", { class: "big", id: "status-fair" }, lines.fairness),
      h(
        "div",
        { class: "small muted" },
        `Solved in ${fmt(wallMs / 1000, 1)} seconds in your browser. The independent rule checker passed ${passed} of ${active} rules (${check.totalChecks} single checks).`,
      ),
    ),
  );
  const why = whyNot(report, handlers);
  if (why) container.append(h("div", { style: "margin-top: 16px" }, why));
  container.append(h("h3", { style: "margin-top: 24px" }, "Who works when"), rosterGrid(problem, report));
  container.append(
    h(
      "div",
      { class: "table-actions", style: "margin-top: 12px" },
      h("button", { type: "button", class: "btn", id: "csv", onclick: handlers.onCsv }, "Download CSV"),
      h("button", { type: "button", class: "btn", id: "share", onclick: handlers.onShare }, "Copy share link"),
      h("span", { class: "small muted", id: "share-msg", "aria-live": "polite" }),
    ),
  );
  container.append(
    h(
      "div",
      { class: "grid-2", style: "margin-top: 24px" },
      h("div", {}, h("h3", {}, "Hours per person"), hoursTable(problem, report)),
      h("div", {}, h("h3", {}, "Rule check"), h("div", { class: "card", id: "rule-check" }, checkList(check))),
    ),
  );
  return check;
}
