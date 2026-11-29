# Shift Solver

Build a fair work roster in your browser with a real optimizer.

**Live demo:** https://maryam-nisar-ahmad.github.io/shift-solver/

![The start of the page: a colorful roster grid filling in, a "Try the cafe" button, stat cards and key findings](docs/screenshot.png)

## What it does

Making a work schedule for a team is hard. People have days they can not work, the law asks for rest time, every shift needs enough people with the right skills, and everybody wants it to be fair. Most small businesses still do this by hand in a spreadsheet.

On this page you enter your team and your rules, press **Solve**, and an optimizer builds the roster in a few seconds:

- Four ready examples: a small cafe (6 people), a hospital ward (12 people, night shifts, skills), the same ward in a bad week with too few night nurses, and a call center (20 people).
- Every table and rule can be edited.
- The result is a roster grid, hours per person (with each person's target), night and weekend shifts per person, and a rule check list with a tick for every rule.
- If the rules can not all be met, the page says how many places stay empty, explains why from the data, and suggests rule changes that really help.
- A comparison with a simple hand-made method shows what the optimizer gains.
- Download the roster as CSV, or copy a share link that holds your whole input.

Everything runs in the browser. Nothing is sent to a server.

You go through three clear steps: pick a team, change the team and rules if you like, then press **Solve my roster**. The result opens in tabs: Result, Compare, Why not 100 percent?, How it works, and Limits.

![The result for the hospital ward: a green "Every shift is full" banner and the weekly roster, with early (sun), late (sunset) and night (moon) shifts in their own colors](docs/screenshot-result.png)

Each shift kind has its own color and icon: early shifts are amber with a sun, late shifts are pink with a sunset, night shifts are violet with a moon and stripes. Every cell also shows a short name and the start time, so the colors are never the only signal. There is a light and a dark mode, and the page works on a phone.

## What is an optimizer?

An optimizer is a program that finds the best choice among a huge number of possible choices. You describe what must be true (the rules) and what you want (for example, fair hours). It then searches in a clever way, so it does not need to try every roster one by one. When it stops, it can also tell you how close its answer is to the best possible one.

This project uses [HiGHS](https://highs.dev/), a professional open source solver, compiled to WebAssembly (a fast format that runs inside the browser). The roster is written as a "mixed integer linear program": a list of yes or no choices ("does Anna work Tuesday night?") with rules written as simple sums.

## The rules

1. Every shift gets exactly the number of people it needs.
2. Everyone on a shift has the skill the shift needs (for example "night" or "lead").
3. Nobody works on a day they marked as not available.
4. Nobody works two shifts at the same time.
5. At most one shift per person per day (can be switched off).
6. Nobody works more than their weekly hours, or more than a daily maximum.
7. Minimum rest between two shifts, 11 hours by default. This is the common rule in German working time law (Arbeitszeitgesetz). The gap is measured with real times, so a night shift from 22:00 to 06:00 counts correctly across midnight.
8. Nobody works more than N days in a row.
9. Everyone gets at least N days off in the week.

## How it works

The solve has two steps, both inside a Web Worker (a background thread), so the page never freezes:

1. **Fill as many places as possible.** The solver finds the smallest possible number of empty places and proves it. Usually this number is 0.
2. **Make it fair.** With exactly that number of empty places, the solver makes the plan as fair as it can. It stops when the plan is proven within 5 percent of the fairest one, or after 20 seconds. Because the number of empty places is fixed, this can never cost an extra empty place.

"Fair" means three things, each measured against a person's **target hours** (their normal hours, or their weekly maximum if no target is given), so part timers are not pushed up to full time hours:

- even hours: the gap between the highest and lowest "hours as a share of target",
- even night shifts, and even weekend shifts (per full time week).

All weights are in one place, [`src/model/weights.ts`](src/model/weights.ts). From most to least important: empty places (always first, see step 1), then fairness (times the fairness slider, 0 to 10), then wished days off, then overtime above target hours.

After the solve, an **independent rule checker** ([`src/model/checkRules.ts`](src/model/checkRules.ts)) tests every rule again on the finished roster with plain code. It does not use the solver. The ticks on the page come from this checker, and the tests prove that every solver result passes it.

The page always says how good the plan is, for example: "Empty places: none, every shift is full. Fairness: proven within 4.8 percent of the best possible plan." If the time limit stops the solver, it says "best found in the time limit, may not be optimal" and how far from the best the plan might be.

## How the "why not" explanation works

When some places must stay empty, the page looks at each short shift and counts, from the data:

- how many people have the skill the shift needs,
- how many of them are not available that day,
- how many already work this shift,
- and for everybody else, which rule would break if they were added (weekly hours, rest, days in a row, days off, another shift that day). This uses the rule checker.

Example from the ward with too few night nurses: "Saturday Night (22:00 to 06:00) is short by 1 of 2 people. Only 5 people have the "night" skill. Bilal, David and Hamid are not available on Saturday. 1 person already works this shift. Anna would go over their weekly hours."

Then it builds small rule changes from what blocked people (for example "Let Elif work up to 40 hours this week instead of 32" or "Ask David to work on Saturday"), and **solves again** for each one. Only changes that really fill places are shown, with the new number of empty places, and one click applies them.

## Results

Measured with `npm run bench` on 2026-11-29 (Node.js 22, Intel Core i7-8650U laptop). The page reads these numbers from [`src/data/benchmark.json`](src/data/benchmark.json). "vs" means optimizer vs hand-made method; lower is better.

| Example | People | Result | Gap | Time | Empty places | Hour spread (points) |
| --- | --- | --- | --- | --- | --- | --- |
| Corner cafe | 6 | within 5 % | 4.82 % | 1.5 s | 0 vs 0 | 25 vs 25 |
| Hospital ward | 12 | within 5 % | 5 % | 5.3 s | 0 vs 1 | 20 vs 40 |
| Ward with too few night nurses | 12 | within 5 % | 0.79 % | 0.7 s | 3 vs 3 | 0 vs 0 |
| Call center | 20 | within 5 % | 3.95 % | 3.5 s | 0 vs 0 | 15 vs 30 |

In headless Microsoft Edge on the same laptop the examples took 1.7 to 9.7 seconds (the hospital ward is the slowest).

The **hand-made method** is a fair opponent, not a straw man: it fills the hardest shifts first, gives each place to the person with the lowest share of their target hours, and never breaks a rule. On **30 seeded random teams** (6 to 16 people) the optimizer was better on 28, equal on 2 and worse on 0. On the cafe both methods find an equally fair plan.

Honest note: 17 of the 30 random teams stopped at the 20 second limit. Their plans still pass every rule and still beat or tie the hand-made method, but the solver could not prove how close they are to the best one.

## How to run it

You need [Node.js](https://nodejs.org/) 22 or newer. No environment variables or keys are needed.

```
npm ci
npm run dev        # open the page at http://localhost:5173/shift-solver/
npm test           # all tests (about 2 minutes, it really solves many problems)
npm run build      # build the site into dist/
npx vite preview   # serve the built site at http://localhost:4173/shift-solver/
npm run bench      # measure everything again and rewrite src/data/benchmark.json (about 8 minutes)
```

Optional check of the built site in headless Microsoft Edge (desktop and phone width, light and dark mode, contrast in every tab, touch targets of at least 44 px on a phone, no console errors, the solver really solves, tabs work with the keyboard, reduced motion). It also makes `docs/screenshot.png` and `docs/screenshot-result.png`. You need Python 3.10 or newer and Edge installed:

```
python -m venv .venv
# Windows:        .venv\Scripts\python -m pip install playwright pillow
# macOS or Linux: .venv/bin/python -m pip install playwright pillow
npm run build
# Windows:        .venv\Scripts\python scripts/check_site.py
# macOS or Linux: .venv/bin/python scripts/check_site.py
```

The site is deployed to GitHub Pages by [`.github/workflows/pages.yml`](.github/workflows/pages.yml) on every push to `main`.

## Project layout

```
src/model/       the math and the rules (no page code)
  buildLp.ts       turns a problem into model text for the solver
  solve.ts         the two step solve
  checkRules.ts    the independent rule checker
  explain.ts       plain sentences for empty places
  suggest.ts       rule changes, checked by solving again
  greedy.ts        the hand-made method
  metrics.ts       the same measures for both methods
src/worker/      runs the solver in a Web Worker
src/presets/     the four example teams
src/ui/          page parts: tables, roster grid, charts, comparison
scripts/         benchmark and site check
tests/           vitest tests
```

## Limits

- It plans one week at a time. It does not know about last week, so rest and days in a row start fresh on Monday.
- No live changes: if someone calls in sick, edit the table and solve again.
- It was tested on small teams: up to 20 people in the examples and up to 60 people in the scaling test.
- Solve time grows with team size. In the scaling test, teams of 20, 40 and 60 people all stopped at the 20 second limit, so their plans are good but not proven close to the best.
- Fairness is measured over this one week only.
- The suggestions try one small change at a time. A mix of changes may help more.
- The example teams are made up. They are not real people.

## Credits

- [HiGHS](https://highs.dev/), the optimization solver, MIT license.
- [highs-js](https://github.com/lovasoa/highs-js) by Ophir Lojkine, the WebAssembly build of HiGHS, MIT license.
- The 11 hour rest rule and the night time window (23:00 to 06:00) follow the German Arbeitszeitgesetz.
- Colors follow a color blind safe palette; every color also has a text code or a pattern.

## License

MIT, see [LICENSE](LICENSE).
