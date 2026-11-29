// Shows a solve result: status banner, weekly calendar, legend, hours per
// person, rule check list, and (in its own tab) the "why not" panel.

import { checkRules, type CheckReport } from "../model/checkRules";
import { targetOf } from "../model/eligibility";
import type { SolveReport } from "../model/report";
import { personStats } from "../model/stats";
import type { Change } from "../model/suggest";
import { shiftHours } from "../model/time";
import { DAY_NAMES, DAY_SHORT, type Problem } from "../model/types";
import { clear, fmt, h, reducedMotion } from "./dom";
import { avatar } from "./editor";
import { icon } from "./icons";
import { KIND_ICON, KIND_TEXT, shiftStyles } from "./shiftStyle";

export interface ResultHandlers {
  onApply: (change: Change) => void;
  onCsv: () => void;
  onShare: () => void;
}

export function statusLines(report: SolveReport, timeLimit: number): { empty: string; fairness: string; good: boolean; head: string } {
  const { solution } = report;
  if (solution.quality === "failed") {
    return { head: "No roster found", empty: "No plan was found in the time limit.", fairness: "Try a smaller team or fewer rules.", good: false };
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
  const head = n === 0 ? "Every shift is full" : `${n} ${n === 1 ? "place" : "places"} could not be filled`;
  return { head, empty, fairness, good: n === 0 && solution.quality !== "time-limit" };
}

// ---------- tooltip ----------
let tooltip: HTMLElement | null = null;

function showTip(target: HTMLElement): void {
  const text = target.dataset.tip;
  if (!text) return;
  if (!tooltip) {
    tooltip = h("div", { class: "tooltip", role: "tooltip", id: "roster-tooltip" });
    document.body.append(tooltip);
  }
  const [title, ...rest] = text.split("\n");
  tooltip.replaceChildren(h("b", {}, title), ...rest.flatMap((line) => [line, h("br")]));
  tooltip.hidden = false;
  const r = target.getBoundingClientRect();
  const tw = tooltip.offsetWidth;
  const th = tooltip.offsetHeight;
  const left = Math.max(8, Math.min(window.innerWidth - tw - 8, r.left + r.width / 2 - tw / 2));
  const top = r.top - th - 8 > 8 ? r.top - th - 8 : r.bottom + 8;
  tooltip.style.left = `${left}px`;
  tooltip.style.top = `${top}px`;
}

function hideTip(): void {
  if (tooltip) tooltip.hidden = true;
}

function wireTooltips(root: HTMLElement): void {
  root.addEventListener("mouseover", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("[data-tip]");
    if (t) showTip(t);
  });
  root.addEventListener("mouseout", hideTip);
  root.addEventListener("focusin", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("[data-tip]");
    if (t) showTip(t);
  });
  root.addEventListener("focusout", hideTip);
  root.addEventListener("click", (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("[data-tip]");
    if (t) showTip(t);
  });
  window.addEventListener("scroll", hideTip, { passive: true });
}

// ---------- calendar ----------
function calendar(problem: Problem, report: SolveReport, handlers: ResultHandlers): HTMLElement {
  const styles = shiftStyles(problem);
  const animate = !reducedMotion();
  const stats = new Map(personStats(problem, report.solution.roster).map((s) => [s.personId, s]));
  const table = h("table", { class: "roster" });
  const head = h("tr", {}, h("th", { class: "person", scope: "col" }, "Person"));
  DAY_SHORT.forEach((d, i) => head.append(h("th", { scope: "col", class: i >= 5 ? "weekend" : "" }, h("abbr", { title: DAY_NAMES[i], style: "text-decoration: none" }, d))));
  table.append(h("thead", {}, head));
  const body = h("tbody");
  let n = 0;
  const cell = (cls: string, kind: string, iconName: string, code: string, time: string | null, tip: string) => {
    const el = h(
      "span",
      { class: `cell ${cls} kind-${kind}`, tabindex: 0, "data-tip": tip, "aria-label": tip.replace(/\n/g, ", ") },
      icon(iconName),
      h("b", {}, code),
      time ? h("span", { class: "time" }, time) : null,
    );
    if (animate) {
      el.classList.add("pop");
      el.style.animationDelay = `${Math.min(n * 14, 900)}ms`;
      // Play once: going back to the Result tab later does not replay it.
      el.addEventListener("animationend", () => el.classList.remove("pop"), { once: true });
    }
    n++;
    return el;
  };
  for (const person of problem.people) {
    const st = stats.get(person.id);
    const row = h(
      "tr",
      {},
      h(
        "th",
        { scope: "row", class: "person" },
        h("span", { class: "who" }, avatar(person.name, true), h("span", { class: "nm" }, person.name)),
      ),
    );
    for (let d = 0; d < 7; d++) {
      const td = h("td", { class: d >= 5 ? "weekend" : "" });
      for (const shift of problem.shifts) {
        if (shift.day !== d || !report.solution.roster[shift.id]?.includes(person.id)) continue;
        const sty = styles.get(shift.name)!;
        const tip = `${shift.name}\n${DAY_NAMES[d]}, ${sty.times}\n${fmt(shiftHours(shift))} hours, ${person.name}${st ? ` (${fmt(st.hours)} h this week)` : ""}`;
        td.append(cell(sty.kind === "night" ? "night" : "", sty.kind, KIND_ICON[sty.kind], sty.code, shift.start, tip));
      }
      if (person.unavailableDays.includes(d) && !td.childElementCount) {
        td.append(h("span", { class: "away", title: `${person.name} is not available on ${DAY_NAMES[d]}` }, icon("userx"), "away"));
      }
      row.append(td);
    }
    body.append(row);
  }
  if (report.solution.emptyPlaces > 0) {
    const row = h(
      "tr",
      {},
      h("th", { scope: "row", class: "person" }, h("span", { class: "who" }, h("span", { class: "avatar sm c-red" }, "!"), h("span", { class: "nm" }, "Empty places"))),
    );
    for (let d = 0; d < 7; d++) {
      const td = h("td", { class: d >= 5 ? "weekend" : "" });
      for (const shift of problem.shifts) {
        const missing = shift.required - (report.solution.roster[shift.id]?.length ?? 0);
        if (shift.day !== d || missing <= 0) continue;
        const sty = styles.get(shift.name)!;
        td.append(cell("empty", sty.kind, "alert", `needs ${missing}`, null, `${shift.name}: needs ${missing} more\n${DAY_NAMES[d]}, ${sty.times}\nSee "Why not 100 percent?"`));
      }
      row.append(td);
    }
    body.append(row);
  }
  table.append(body);

  const legend = h("ul", { class: "legend", "aria-label": "Legend" });
  for (const sty of styles.values()) {
    legend.append(
      h(
        "li",
        {},
        h("span", { class: `cell kind-${sty.kind}${sty.kind === "night" ? " night" : ""}` }, icon(KIND_ICON[sty.kind]), h("b", {}, sty.code)),
        `${sty.name}, ${sty.times} (${KIND_TEXT[sty.kind].toLowerCase()})`,
      ),
    );
  }
  if (report.solution.emptyPlaces > 0) {
    legend.append(h("li", {}, h("span", { class: "cell empty kind-early" }, icon("alert"), h("b", {}, "needs 1")), "Empty place"));
  }

  const scroll = h("div", { class: "roster-scroll", tabindex: 0, role: "region", "aria-label": "Roster, scrolls sideways on small screens" }, table);
  wireTooltips(scroll);
  return h(
    "div",
    { class: "card calendar-card" },
    h(
      "div",
      { class: "calendar-head" },
      h("h3", {}, "Who works when"),
      h(
        "div",
        { class: "actions" },
        h("button", { type: "button", class: "btn", id: "csv", onclick: handlers.onCsv }, icon("download"), "Download CSV"),
        h("button", { type: "button", class: "btn", id: "share", onclick: handlers.onShare }, icon("link"), "Copy share link"),
      ),
    ),
    scroll,
    legend,
  );
}

// ---------- hours ----------
function hoursCard(problem: Problem, report: SolveReport): HTMLElement {
  const stats = personStats(problem, report.solution.roster);
  const scale = Math.max(1, ...problem.people.map((p) => p.maxHoursPerWeek), ...stats.map((st) => st.hours));
  const list = h("ul", { class: "hours-list" });
  problem.people.forEach((person, i) => {
    const st = stats[i];
    const target = targetOf(person);
    // Near target: within 10 percent (or 2 hours) of it.
    const band = Math.max(2, target * 0.1);
    const status = st.hours > target + 1e-9 ? "over" : st.hours >= target - band ? "near" : "under";
    const word = status === "over" ? "over target" : status === "near" ? "near target" : "under target";
    const fill = h("span", { class: `fill ${status}`, style: `width: 0%` });
    const finalWidth = `${(100 * st.hours) / scale}%`;
    fill.dataset.width = finalWidth;
    if (reducedMotion()) fill.style.width = finalWidth;
    list.append(
      h(
        "li",
        { class: "hours-row", title: `${person.name}: ${fmt(st.hours)} of ${fmt(target)} target hours, ${word}` },
        h("span", { class: "who" }, avatar(person.name, true), h("span", { class: "nm" }, person.name)),
        h(
          "span",
          { class: "bar", role: "img", "aria-label": `${fmt(st.hours)} of ${fmt(target)} hours, ${word}` },
          fill,
          h("span", { class: "target", style: `left: ${(100 * target) / scale}%` }),
        ),
        h(
          "span",
          { class: "nums" },
          h("strong", {}, `${fmt(st.hours)} h`),
          h("span", { class: "muted" }, `of ${fmt(target)}`),
          st.nights ? h("span", { class: "count-pill night", title: "Night shifts" }, icon("moon"), String(st.nights)) : null,
          st.weekends ? h("span", { class: "count-pill weekend", title: "Weekend shifts" }, icon("calendar"), String(st.weekends)) : null,
        ),
      ),
    );
  });
  // Grow the bars after they are on the page.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      list.querySelectorAll<HTMLElement>(".fill").forEach((f) => (f.style.width = f.dataset.width ?? "0%"));
    }),
  );
  return h(
    "div",
    { class: "card" },
    h("h3", {}, h("span", { class: "circle c-indigo", style: "width: 34px; height: 34px; border-radius: 10px" }, icon("chart")), "Hours per person"),
    list,
    h(
      "div",
      { class: "hours-key" },
      h("span", {}, h("span", { class: "key under" }), "under target"),
      h("span", {}, h("span", { class: "key near" }), "near target"),
      h("span", {}, h("span", { class: "key over" }), "over target"),
      h("span", {}, h("span", { class: "key target" }), "target"),
      h("span", {}, h("span", { class: "count-pill night" }, icon("moon"), "n"), " night shifts"),
      h("span", {}, h("span", { class: "count-pill weekend" }, icon("calendar"), "n"), " weekend shifts"),
    ),
  );
}

function checkList(report: CheckReport): HTMLElement {
  const list = h("ul", { class: "checks" });
  for (const r of report.results) {
    const state = !r.active ? "off" : r.ok ? "ok" : "fail";
    const text = state === "ok" ? `Passed, ${r.checks}` : state === "fail" ? `Not met, ${r.problems.length}` : "Switched off";
    const item = h("li", { class: state }, h("span", { class: "icon-dot", "aria-hidden": "true" }, icon(state === "ok" ? "check" : state === "fail" ? "x" : "minus")));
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

export function renderResult(
  container: HTMLElement,
  problem: Problem,
  report: SolveReport,
  timeLimit: number,
  wallMs: number,
  handlers: ResultHandlers & { onWhy: () => void },
): CheckReport {
  clear(container);
  const check = checkRules(problem, report.solution.roster);
  const lines = statusLines(report, timeLimit);
  const passed = check.results.filter((r) => r.active && r.ok).length;
  const active = check.results.filter((r) => r.active).length;
  container.append(
    h(
      "div",
      { class: `banner ${lines.good ? "good" : "warn"}`, id: "status-card" },
      h("span", { class: "circle" }, icon(lines.good ? "check" : "alert")),
      h(
        "div",
        {},
        h("div", { class: "head" }, lines.head),
        h("p", { class: "fair", id: "status-empty" }, lines.empty),
        h("p", { class: "fair", id: "status-fair" }, lines.fairness),
        h(
          "p",
          { class: "meta" },
          `Solved in ${fmt(wallMs / 1000, 1)} seconds in your browser. The independent rule checker passed ${passed} of ${active} rules (${check.totalChecks} single checks).`,
        ),
        report.solution.emptyPlaces > 0
          ? h("button", { type: "button", class: "btn", style: "margin-top: 8px", onclick: handlers.onWhy }, icon("search"), "See why and what would help")
          : null,
      ),
    ),
  );
  container.append(h("div", { style: "margin-top: 20px" }, calendar(problem, report, handlers)));
  container.append(
    h(
      "div",
      { class: "grid-2", style: "margin-top: 20px" },
      hoursCard(problem, report),
      h(
        "div",
        { class: "card" },
        h("h3", {}, h("span", { class: "circle c-green", style: "width: 34px; height: 34px; border-radius: 10px" }, icon("shield")), "Rule check"),
        h("div", { id: "rule-check" }, checkList(check)),
      ),
    ),
  );
  return check;
}

export function renderResultEmpty(container: HTMLElement, onTry: () => void): void {
  clear(container);
  container.append(
    h(
      "div",
      { class: "empty-state" },
      h("span", { class: "circle c-indigo" }, icon("calendar")),
      h("h3", {}, "No roster yet"),
      h("p", { class: "muted" }, "Pick a team above and press Solve my roster. Your weekly calendar shows up here."),
      h("button", { type: "button", class: "btn primary", onclick: onTry }, "Try the cafe"),
    ),
  );
}

// ---------- why not ----------
export function renderWhy(
  container: HTMLElement,
  report: SolveReport | null,
  handlers: ResultHandlers & { onShortWard: () => void },
): void {
  clear(container);
  if (!report || report.solution.emptyPlaces === 0) {
    container.append(
      h(
        "div",
        { class: "empty-state", id: "why-empty" },
        h("span", { class: "circle c-green" }, icon("check")),
        h("h3", {}, report ? "Nothing to explain" : "No roster yet"),
        h(
          "p",
          { class: "muted" },
          report
            ? "Every shift is full. To see how the page explains a roster that can not be filled, try the ward with too few night nurses."
            : "When some places can not be filled, this tab explains why from the data and suggests changes that really help.",
        ),
        h("button", { type: "button", class: "btn", onclick: handlers.onShortWard }, icon("alert"), "Try the ward with too few night nurses"),
      ),
    );
    return;
  }
  const { solution } = report;
  const box = h("div", { class: "card", id: "why" });
  box.append(
    h("h3", {}, h("span", { class: "circle c-amber", style: "width: 34px; height: 34px; border-radius: 10px" }, icon("search")), "Why not 100 percent?"),
    h(
      "p",
      { class: "muted" },
      solution.emptyProven
        ? `The optimizer proved that with these rules at least ${solution.emptyPlaces} ${solution.emptyPlaces === 1 ? "place stays" : "places stay"} empty. Here is what the data says about each short shift.`
        : "Some places stay empty. Here is what the data says about each short shift.",
    ),
  );
  for (const e of report.explanations) {
    const facts = h(
      "div",
      { class: "facts" },
      h("span", { class: "fact c-indigo" }, icon("users"), e.skill ? `${e.withSkill} with "${e.skill}" skill` : `${e.withSkill} could take it`),
      e.notAvailable.length ? h("span", { class: "fact c-red" }, icon("userx"), `${e.notAvailable.length} away`) : null,
      e.onShift ? h("span", { class: "fact c-green" }, icon("check"), `${e.onShift} already on it`) : null,
      e.blocked.length ? h("span", { class: "fact c-amber" }, icon("alert"), `${e.blocked.reduce((t, b) => t + b.people.length, 0)} blocked by a rule`) : null,
    );
    box.append(
      h(
        "div",
        { class: "shortage" },
        h("span", { class: "circle c-red" }, icon("alert")),
        h("div", {}, h("p", {}, h("strong", {}, e.sentences[0])), facts, ...e.sentences.slice(1).map((t) => h("p", { class: "small" }, t))),
      ),
    );
  }
  const help = h("div", { class: "card", style: "margin-top: 16px" });
  help.append(h("h3", {}, h("span", { class: "circle c-teal", style: "width: 34px; height: 34px; border-radius: 10px" }, icon("bulb")), "What would help"));
  if (report.suggestions.length === 0) {
    help.append(
      h(
        "p",
        { class: "muted" },
        report.ideasChecked > 0
          ? `${report.ideasChecked} small changes were tried by solving again. None of them fills an empty place on its own.`
          : "No small rule change was found to try. Adding people or skills would help.",
      ),
    );
  } else {
    help.append(h("p", { class: "small muted" }, `${report.ideasChecked} small changes were tried by solving again. These ones really help:`));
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
            h("span", { class: "small" }, `Fills ${filled} of ${sug.emptyBefore} empty ${sug.emptyBefore === 1 ? "place" : "places"} (${sug.emptyAfter} left), checked by solving again.`),
          ),
          h("button", { type: "button", class: "btn primary", onclick: () => handlers.onApply(sug.change) }, "Apply and solve again"),
        ),
      );
    }
    help.append(list);
  }
  container.append(box, help);
}
