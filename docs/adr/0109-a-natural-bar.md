# 109. A natural bar

Date: 2026-12-07

## Status

Proposed.

## Context

v21's bar is 0.2–0.9 scale lengths (0.45 by default, 0.5–0.55 in the presets); real bars are 1–1.7 (Erwin 2005: about 1.2–1.5). The bar holds 28% of the stars (`wbar = bar · 0.4 · (1 − bulge)`), against 10–20% of the light of a real one, and the arms, which start at its end (`arm_r0`, `arm_inner`), then start at 0.5 scale lengths. The ring at 1.35–1.5 stands at about 3 times the bar's length; real R1 rings lie at about 1.2 times it.

## Decision

With `barAuto` ("Natural bar", 0 in the core, 1 on the page) the bar's semi-major axis is `barLenOf(P) = min(1.7, barLen · 2.6)`: the default bar is 1.2, and the slider's range 0.2–0.9 maps to 0.5–1.7. Every place that read the bar's length reads this one (the star sampler's bar, the drawn bar sprite, the bar ribbon, the arms' start, `arm_inner` and the arm curves' start), and the bar's share of the stars is `bar · 0.25 · (1 − bulge)`.

## Consequences

- The core is v21's. Nothing changes without the flag.
- The ring needs no change: at 1.2 times a 1.2 bar it is at 1.45, where the presets already put it (`ringR` 1.35–1.5).
- Arms start further out, so for a barred galaxy the arms are shorter between their start and `rmax`; `discAuto` lengthens them.
- Not done: a bar's ends (ansae), its dust lanes, and its boxy or peanut profile on the page (`peanut` is 0 there).
