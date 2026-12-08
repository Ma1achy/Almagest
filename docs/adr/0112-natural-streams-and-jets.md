# 112. Natural streams and jets

Date: 2026-12-08

## Status

Proposed. Amends ADR 0089's strands.

## Context

An audit of the line-work features found:

- A stellar stream fans out: the band's width is `0.03 + 0.3 t²`, eleven times wider at the tip than at the progenitor, and it is one arm only. Real streams (GD-1, Pal 5) keep an almost constant width of 1–2% of the orbit and have a leading and a trailing arm with the progenitor between.
- A jet's lobe is `(3..4) × (0.25 + 1.5 jet)` long, up to 7 units, several disc radii on any host. Real jets in spirals (Seyferts) are a few kpc, inside the disc; kiloparsec-to-megaparsec radio jets belong to giant ellipticals. The counter-jet is drawn at 0.85 of the length and as bright, where Doppler boosting normally hides it and the lobes are symmetric.

## Decision

With `dynAuto` ("Natural shells, streams and jets", 0 in the core, 1 on the page):

- A stream's width is `0.03 + 0.04 |t|`, and the odd strands run to negative `t`, the leading arm on the far side of the progenitor (`streamWidth`, `streamPoint(..., auto)`).
- A jet's length is 0.3 of v21's on a disc host and 0.7 on an elliptical (bulge ≥ 0.95); the counter-jet is as long as the jet but at 0.45 of its alpha.

## Consequences

- The core is v21's. The jet strands' and stream strands' random draws are the same with and without the flag.
- Measured: a stream's width at the tip is 2.3 times that at the progenitor (v21: 10 times; 0.07 against 0.03 of the orbit); a spiral's jet reaches under 0.4 of v21's (`tests/unit/dyn-natural.test.ts`).
- Not done: shells. A wider spread of the satellite's start radius (a 0.5 → 1.5 spread, the stars' energy range) was tried and measured over infall times 30, 70 and 130: the shells' radii did not form a ladder that grows with time, and the outer edge stayed near 3.9, so it was not kept. A real ladder needs the shells' radii to depend on the time since each star's first pericentre (a satellite released over time, or one that loses energy to friction), which is a different model; `shellAxis` is also an explicit slider, and was left as one.
- Not done: tidal dwarfs, which belong to the merger (ADR 0111).
