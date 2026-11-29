// The roster drawing in the hero. Cells fill in one by one, in a loop.
// With "reduce motion" the CSS shows the filled grid and hides the Pause button.

import { DAY_SHORT } from "../model/types";
import { s } from "./dom";
import { icon } from "./icons";

const PEOPLE = ["AN", "BE", "CL", "DA", "EL"];
const AVATAR = ["c-indigo", "c-teal", "c-coral", "c-amber", "c-night"];
const KINDS = [
  { kind: "early", letter: "E", icon: "sun" },
  { kind: "late", letter: "L", icon: "sunset" },
  { kind: "night", letter: "N", icon: "moon" },
];

export function renderHero(container: HTMLElement, pauseButton: HTMLButtonElement): void {
  const cellW = 54;
  const cellH = 34;
  const gap = 6;
  const left = 48;
  const top = 24;
  const width = left + 7 * (cellW + gap);
  const height = top + PEOPLE.length * (cellH + gap);
  const svg = s("svg", {
    class: "hero-svg",
    viewBox: `0 0 ${width} ${height}`,
    role: "img",
    "aria-label": "A roster grid: five people as rows, seven days as columns, cells filling with early, late and night shifts.",
  });

  DAY_SHORT.forEach((d, c) => {
    svg.append(s("text", { class: "label", x: left + c * (cellW + gap) + cellW / 2, y: 14, "text-anchor": "middle" }, d));
  });

  PEOPLE.forEach((who, r) => {
    const y = top + r * (cellH + gap);
    const g = s("g", { class: AVATAR[r] });
    g.append(
      s("circle", { cx: 18, cy: y + cellH / 2, r: 15, style: "fill: currentColor; opacity: 0.18" }),
      s("text", { x: 18, y: y + cellH / 2 + 4, "text-anchor": "middle", class: "label", style: "fill: currentColor" }, who),
    );
    svg.append(g);
    for (let c = 0; c < 7; c++) {
      const x = left + c * (cellW + gap);
      svg.append(s("rect", { class: "slot", x, y, width: cellW, height: cellH, rx: 9 }));
      // A fixed pattern that looks like a real week: about five work days each.
      const v = (r * 3 + c * 2 + (r > 2 ? 1 : 0)) % 7;
      if (v >= 5) continue;
      const k = KINDS[v % 3];
      const delay = (c * PEOPLE.length + r) * 0.11;
      const cell = s("g", { class: `cell kind-${k.kind}`, style: `animation-delay: ${delay.toFixed(2)}s` });
      const glyph = icon(k.icon);
      glyph.setAttribute("x", String(x + 9));
      glyph.setAttribute("y", String(y + cellH / 2 - 7));
      glyph.setAttribute("width", "14");
      glyph.setAttribute("height", "14");
      glyph.setAttribute("style", "color: var(--kind-i)");
      cell.append(
        s("rect", { x, y, width: cellW, height: cellH, rx: 9, style: "fill: var(--kind-t)" }),
        s("rect", { x, y, width: 4, height: cellH, rx: 2, style: "fill: var(--kind-c)" }),
        glyph,
        s("text", { x: x + cellW - 14, y: y + cellH / 2 + 4, "text-anchor": "middle" }, k.letter),
      );
      svg.append(cell);
    }
  });
  container.append(svg);

  pauseButton.addEventListener("click", () => {
    const paused = svg.classList.toggle("paused");
    pauseButton.setAttribute("aria-pressed", String(paused));
    pauseButton.replaceChildren(icon(paused ? "play" : "pause"), paused ? "Play" : "Pause");
    pauseButton.setAttribute("aria-label", paused ? "Play animation" : "Pause animation");
  });
}
