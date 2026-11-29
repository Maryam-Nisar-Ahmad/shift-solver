// The small roster drawing in the hero. Cells fill in one by one, in a loop.
// With "reduce motion" the CSS shows the filled grid and hides the Pause button.

import { DAY_SHORT } from "../model/types";
import { s } from "./dom";

const ROWS = 5;
const CODES = ["E", "L", "N"]; // early, late, night

export function renderHero(container: HTMLElement, pauseButton: HTMLButtonElement): void {
  const cellW = 52;
  const cellH = 30;
  const gap = 6;
  const left = 64;
  const top = 26;
  const width = left + 7 * (cellW + gap);
  const height = top + ROWS * (cellH + gap);
  const svg = s("svg", {
    class: "hero-svg",
    viewBox: `0 0 ${width} ${height}`,
    role: "img",
    "aria-label": "A roster grid: five people as rows, seven days as columns, cells filling with early, late and night shifts.",
  });

  DAY_SHORT.forEach((d, c) => {
    svg.append(s("text", { class: "label", x: left + c * (cellW + gap) + cellW / 2, y: 14, "text-anchor": "middle" }, d));
  });

  let n = 0;
  for (let r = 0; r < ROWS; r++) {
    const y = top + r * (cellH + gap);
    svg.append(s("rect", { class: "slot", x: 0, y: y + 8, width: 48, height: 14, rx: 4 }));
    for (let c = 0; c < 7; c++) {
      const x = left + c * (cellW + gap);
      svg.append(s("rect", { class: "slot", x, y, width: cellW, height: cellH, rx: 6 }));
      // A fixed pattern that looks like a real week: about 5 work days each.
      const v = (r * 3 + c * 2 + (r > 2 ? 1 : 0)) % 7;
      if (v >= 5) continue; // day off
      const type = v % 3;
      const delay = (c * ROWS + r) * 0.11;
      const g = s("g", { class: "cell", style: `animation-delay: ${delay.toFixed(2)}s` });
      g.append(
        s("rect", { x, y, width: cellW, height: cellH, rx: 6, style: `fill: var(--t${type + 1})` }),
        s("rect", { x, y, width: 4, height: cellH, rx: 2, style: `fill: var(--c${type + 1})` }),
        s("text", { x: x + cellW / 2 + 2, y: y + cellH / 2 + 4, "text-anchor": "middle", class: "label", style: "fill: var(--text)" }, CODES[type]),
      );
      svg.append(g);
      n++;
    }
  }
  container.append(svg);
  svg.setAttribute("data-cells", String(n));

  pauseButton.addEventListener("click", () => {
    const paused = svg.classList.toggle("paused");
    pauseButton.setAttribute("aria-pressed", String(paused));
    pauseButton.textContent = paused ? "Play animation" : "Pause animation";
  });
}
