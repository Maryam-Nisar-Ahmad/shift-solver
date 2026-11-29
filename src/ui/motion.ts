// Calm motion helpers: numbers that count up, and a short toast message.
// With "reduce motion" numbers show their final value at once.

import { h, reducedMotion } from "./dom";
import { icon } from "./icons";

/** Counts the text of `el` up to `value` (with `digits` decimals). */
export function countUp(el: HTMLElement, value: number, digits = 0, ms = 900): void {
  const final = value.toFixed(digits);
  if (reducedMotion() || !Number.isFinite(value)) {
    el.textContent = final;
    return;
  }
  const start = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / ms);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = t >= 1 ? final : (value * eased).toFixed(digits);
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

let toastTimer: number | undefined;

/** A short message at the bottom of the screen, for example "Link copied!". */
export function toast(text: string): void {
  const root = document.getElementById("toast-root");
  if (!root) return;
  root.replaceChildren(h("div", { class: "toast", role: "status", id: "toast" }, icon("check"), text));
  if (toastTimer !== undefined) clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => root.replaceChildren(), 2600);
}
