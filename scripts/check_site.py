"""
Checks the built site in headless Microsoft Edge, served under /shift-solver/
like the live GitHub Pages site.

Run after `npm run build`:
    python scripts/check_site.py

Needs Python 3.10+ with `playwright` and `pillow` (pip install playwright pillow).
It uses the Edge that is already installed, so no browser download is needed.

It checks, at desktop (1280 px) and phone (390 px) width, in light and dark mode:
- no console errors or warnings, no failed requests, the solver .wasm loads
  from /shift-solver/assets/
- no sideways scroll of the page
- every visible text has a contrast of at least 4.5 to 1 against its background
- the Solve button really solves an example and every rule check passes
- the share link and the infeasible example work
- with reduced motion, the hero shows its final state and nothing is hidden
It also saves docs/screenshot.png (kept under 100 KB).
"""

from __future__ import annotations

import io
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
PORT = 4317
URL = f"http://localhost:{PORT}/shift-solver/"
VITE = ROOT / "node_modules" / "vite" / "bin" / "vite.js"

# JavaScript that finds text with too little contrast. It walks up the tree to
# find the first solid background, and blends colors with transparency.
CONTRAST_JS = r"""
(skipHero) => {
  const parse = (c) => {
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const blend = (top, bottom) => ({
    r: top.r * top.a + bottom.r * (1 - top.a),
    g: top.g * top.a + bottom.g * (1 - top.a),
    b: top.b * top.a + bottom.b * (1 - top.a),
    a: 1,
  });
  const lum = (c) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const background = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) {
      const bg = parse(getComputedStyle(e).backgroundColor);
      if (bg && bg.a > 0) { layers.push(bg); if (bg.a >= 1) break; }
    }
    let color = { r: 255, g: 255, b: 255, a: 1 };
    const root = parse(getComputedStyle(document.documentElement).backgroundColor);
    if (root && root.a > 0) color = root;
    for (let i = layers.length - 1; i >= 0; i--) color = blend(layers[i], color);
    return color;
  };
  const bad = [];
  let checked = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!node.textContent.trim()) continue;
    const el = node.parentElement;
    if (!el || seen.has(el)) continue;
    seen.add(el);
    const st = getComputedStyle(el);
    if (st.visibility === "hidden" || st.display === "none") continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    if (el.closest(".visually-hidden, [hidden], svg title, option")) continue;
    // The hero drawing is decorative and animated. It is checked in the
    // reduced motion run, where it stands still in its final state.
    if (skipHero && el.closest(".hero-svg")) continue;
    let opacity = 1;
    for (let e = el; e; e = e.parentElement) opacity *= Number(getComputedStyle(e).opacity);
    if (opacity < 0.99 && !el.closest("[disabled]")) {
      bad.push({ text: node.textContent.trim().slice(0, 40), ratio: 0, why: "not fully visible (opacity " + opacity.toFixed(2) + ")" });
      continue;
    }
    if (el.closest("[disabled]")) continue; // disabled controls are exempt in WCAG
    let fg = parse(el instanceof SVGElement ? st.fill : st.color);
    if (!fg) continue;
    const bg = background(el);
    if (fg.a < 1) fg = blend(fg, bg);
    const l1 = lum(fg), l2 = lum(bg);
    const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    checked++;
    if (ratio < 4.5) bad.push({ text: node.textContent.trim().slice(0, 40), ratio: Math.round(ratio * 100) / 100 });
  }
  return { checked, bad };
}
"""


def wait_for_server(url: str, seconds: int = 30) -> None:
    end = time.time() + seconds
    while time.time() < end:
        try:
            with urllib.request.urlopen(url, timeout=2) as r:
                if r.status == 200:
                    return
        except OSError:
            time.sleep(0.3)
    raise RuntimeError(f"preview server did not start at {url}")


def scroll_through(page) -> None:
    """Scroll down step by step so every fade-in section becomes visible."""
    height = page.evaluate("document.documentElement.scrollHeight")
    y = 0
    while y < height:
        page.evaluate(f"window.scrollTo(0, {y})")
        page.wait_for_timeout(120)
        y += 500
        height = page.evaluate("document.documentElement.scrollHeight")
    page.wait_for_timeout(800)


def check_page(browser, width: int, scheme: str, problems: list[str]) -> None:
    name = f"{width}px {scheme}"
    context = browser.new_context(viewport={"width": width, "height": 900}, color_scheme=scheme)
    page = context.new_page()
    messages: list[str] = []
    failed: list[str] = []
    wasm_ok = []
    page.on("console", lambda m: messages.append(f"{m.type}: {m.text}") if m.type in ("error", "warning") else None)
    page.on("pageerror", lambda e: messages.append(f"pageerror: {e}"))
    page.on("requestfailed", lambda r: failed.append(f"{r.url} ({r.failure})"))

    def on_response(r):
        if r.status >= 400:
            failed.append(f"{r.status} {r.url}")
        if r.url.endswith(".wasm") and r.status == 200 and "/shift-solver/assets/" in r.url:
            wasm_ok.append(r.url)

    page.on("response", on_response)
    page.goto(URL)
    page.wait_for_selector("#findings li")

    # Solve the first example and wait for the result.
    page.click("button[data-preset='cafe']")
    page.click("#solve")
    page.wait_for_selector("#status-card", timeout=60000)
    status = page.text_content("#status-card") or ""
    checks = page.locator("#rule-check li.fail").count()
    passed = page.locator("#rule-check li.ok").count()
    if "Empty places: none" not in status:
        problems.append(f"{name}: cafe was not filled: {status[:120]}")
    if checks != 0 or passed < 5:
        problems.append(f"{name}: rule check shows {checks} failed and {passed} passed")
    if not wasm_ok:
        problems.append(f"{name}: the solver .wasm did not load from /shift-solver/assets/")

    if page.is_visible("#cancel"):
        problems.append(f"{name}: the Cancel button is still shown after solving")
    # The comparison toggle draws the bars.
    page.check("#compare-toggle")
    page.wait_for_selector("#compare-bars")

    scroll_through(page)
    overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    if overflow > 0:
        problems.append(f"{name}: page scrolls sideways by {overflow} px")
    result = page.evaluate(CONTRAST_JS, True)
    for b in result["bad"][:15]:
        problems.append(f"{name}: low contrast {b['ratio']} on \"{b['text']}\" {b.get('why', '')}")
    print(f"  {name}: solved ({status.strip()[:70]}...), {passed} rules passed, contrast checked on {result['checked']} texts")

    if width == 1280 and scheme == "light":
        # Cancel stops the worker and keeps the old roster.
        before = page.text_content("#status-card")
        page.click("button[data-preset='ward']")
        page.click("#solve")
        page.wait_for_selector("#cancel", state="visible")
        page.wait_for_timeout(700)
        page.click("#cancel")
        page.wait_for_function("document.querySelector('#solve-line').textContent.startsWith('Cancelled')")
        kept = page.text_content("#status-card")
        if kept != before or page.is_visible("#cancel") or page.is_disabled("#solve"):
            problems.append(f"{name}: Cancel did not keep the old roster or did not reset the buttons")
        else:
            print("  cancel: solver stopped, old roster kept")
        # After a cancel a new solve still works (a fresh worker starts).
        page.click("button[data-preset='cafe']")
        page.click("#solve")
        page.wait_for_function("document.querySelector('#solve-line').textContent.startsWith('Done')", timeout=60000)

        # Bad input gives a clear message and no solve.
        field = page.locator("#people-table tbody tr").first.locator("input[type=number]").first
        field.fill("-5")
        field.dispatch_event("change")
        page.click("#solve")
        errors = page.text_content("#errors") if page.is_visible("#errors") else ""
        if "weekly hours must be 0 or more" not in (errors or ""):
            problems.append(f"{name}: no clear error for negative hours, got: {errors!r}")
        else:
            print("  bad input: clear error shown, nothing solved")

        # The infeasible example shows the explanation and checked suggestions.
        page.click("button[data-preset='ward-short']")
        page.click("#solve")
        page.wait_for_selector("#why", timeout=90000)
        why = page.text_content("#why") or ""
        if "short by" not in why or "Apply and solve again" not in why:
            problems.append(f"{name}: the short ward did not explain itself: {why[:160]}")
        else:
            print("  short ward: explanation and suggestions shown")
        page.wait_for_timeout(1500)  # let the roster cells finish their short pop-in
        result = page.evaluate(CONTRAST_JS, True)
        for b in result["bad"][:10]:
            problems.append(f"{name} (short ward): low contrast {b['ratio']} on \"{b['text']}\"")

        # The share link loads the same team again.
        page.click("#share")
        page.wait_for_function("location.hash.startsWith('#z.') || location.hash.startsWith('#j.')")
        link = page.url
        page2 = context.new_page()
        page2.goto(link)
        page2.wait_for_selector("#people-table tbody tr")
        rows = page2.locator("#people-table tbody tr").count()
        if rows != 12:
            problems.append(f"{name}: the share link loaded {rows} people, expected 12")
        else:
            print("  share link: loads the same team")
        page2.close()

    if messages:
        problems.extend(f"{name}: console {m}" for m in messages)
    if failed:
        problems.extend(f"{name}: failed request {f}" for f in failed)
    context.close()


def check_reduced_motion(browser, problems: list[str]) -> None:
    context = browser.new_context(viewport={"width": 1280, "height": 900}, reduced_motion="reduce")
    page = context.new_page()
    page.goto(URL)
    page.wait_for_selector(".hero-svg .cell")
    state = page.evaluate(
        """() => {
          const cells = [...document.querySelectorAll('.hero-svg .cell')];
          const reveal = [...document.querySelectorAll('.reveal')];
          return {
            cells: cells.length,
            hiddenCells: cells.filter(c => getComputedStyle(c).opacity !== '1').length,
            animated: cells.filter(c => getComputedStyle(c).animationName !== 'none').length,
            hiddenSections: reveal.filter(r => getComputedStyle(r).opacity !== '1').length,
            pauseShown: getComputedStyle(document.querySelector('#hero-pause')).display !== 'none',
          };
        }"""
    )
    if state["hiddenCells"] or state["animated"] or state["hiddenSections"] or state["pauseShown"]:
        problems.append(f"reduced motion: final state not shown: {state}")
    else:
        print(f"  reduced motion: {state['cells']} hero cells shown filled, no animation, all sections visible")
    for scheme in ("light", "dark"):
        page.emulate_media(color_scheme=scheme)
        scroll_through(page)
        result = page.evaluate(CONTRAST_JS, False)
        for b in result["bad"][:10]:
            problems.append(f"reduced motion {scheme}: low contrast {b['ratio']} on \"{b['text']}\" {b.get('why', '')}")
        print(f"  reduced motion {scheme}: contrast checked on {result['checked']} texts, hero included")
    page.click("#solve")
    page.wait_for_selector("#status-card", timeout=60000)
    popped = page.evaluate("[...document.querySelectorAll('.chip')].filter(c => getComputedStyle(c).opacity !== '1').length")
    if popped:
        problems.append(f"reduced motion: {popped} roster cells are not fully shown")
    context.close()


def screenshot(browser) -> None:
    context = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1, color_scheme="light", reduced_motion="reduce")
    page = context.new_page()
    page.goto(URL)
    page.wait_for_selector("#findings li")
    png = page.screenshot()
    context.close()
    image = Image.open(io.BytesIO(png)).convert("RGB")
    out = ROOT / "docs" / "screenshot.png"
    out.parent.mkdir(exist_ok=True)
    for colors in (128, 64, 32):
        small = image.quantize(colors=colors, method=Image.Quantize.MEDIANCUT)
        small.save(out, optimize=True)
        if out.stat().st_size < 100_000:
            break
    print(f"  screenshot: {out.relative_to(ROOT)} ({out.stat().st_size // 1024} KB)")


def main() -> int:
    if not (ROOT / "dist" / "index.html").exists():
        print("Run `npm run build` first.")
        return 1
    server = subprocess.Popen(
        ["node", str(VITE), "preview", "--port", str(PORT), "--strictPort"],
        cwd=ROOT,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    problems: list[str] = []
    try:
        wait_for_server(URL)
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="msedge", headless=True)
            for width in (1280, 390):
                for scheme in ("light", "dark"):
                    check_page(browser, width, scheme, problems)
            check_reduced_motion(browser, problems)
            screenshot(browser)
            browser.close()
    finally:
        server.terminate()
        server.wait(timeout=10)
    if problems:
        print(f"\n{len(problems)} problem(s):")
        for pr in problems:
            print(" -", pr)
        return 1
    print("\nAll site checks passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
