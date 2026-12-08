# 108. A natural disc: long arms, a steady profile, a truncation

Date: 2026-12-07

## Status

Proposed.

## Context

An audit of the single galaxy against real discs found three faults in v21's disc:

- The arms end abruptly: each arm's `rmax` is 2.1–2.7 scale lengths and it fades over 0.4. Real arms run to 3–4 scale lengths and fade into the disc.
- Stars are placed with an exponential radius and accepted with `(1 − as) + as · arm`, so where the arms are the acceptance is higher than where they are not. At the arms' end the surface density, times e^R, falls from about 65 000 to 35 000 in the statistics test (a drop of 1.8 times): a visible step in the stars' density just where the arms stop.
- The disc is never truncated: `RMAX` is 240 (ADR notes Q13, where v21 meant 4.2), so 2.4% of the disc's stars lie beyond 5 scale lengths. Real discs truncate at 3–4.5.

## Decision

With `discAuto` ("Natural disc", 0 in the core, 1 on the page):

- Each arm's `rmax` is 3.0–3.8, drawn as before, and its fade is one scale length. The arm line-work (`curves.ts`) follows the arm to its own end instead of v21's cap of 2.1 + 0.5 (1 − bulge).
- The sampler's acceptance is divided by `1 − as + as · armMean(R)` and multiplied by `1 − as`, where `armMean` is the arm density averaged over the angle (each arm is a bump of integral `w √π · half`, so its mean is `amp · fade · w √π / (2 · arms)`). The arms take the same share of the stars at every radius, so the radial profile stays exponential across the arms' end.
- The disc's stars thin out smoothly between 3.5 and 5 scale lengths: past 3.5 a candidate is rejected with probability `ss(3.5, 5, R)`.

`GalaxyFlag.discAuto` (256) carries it to the shader; the extra draw of the truncation is taken only past 3.5 and only with the flag, so the draw order of every other galaxy is unchanged.

## Consequences

- The core is v21's: every change is behind the flag.
- Measured over six seeds (`tests/unit/disc-natural.test.ts`), surface density times e^R is within 4% from 1.5 to 3.5 scale lengths (v21: down 1.8 times by 3), and the share of stars past 5 scale lengths is 0.075% against 2.4%.
- `armMean` takes no account of spurs or flocculence, and for wide arms (the slider goes to 0.8) the bumps overlap, so it is an upper bound there and the profile has a small residual step.
- Also with `discAuto`: the arms' pitch is held to 30° (`pitchOf`; the loose presets' 36–38° is above the 20–30° of real Sc and Sd), the arm share of stars to 0.5 (`armStrengthOf`; 2:1 old-star contrast, not 5:1), and the dust lane lies on the arm's inner, concave side (v21: the outer side), checked on a render of the Dusty spiral.
