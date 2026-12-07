# 110. Thickness and bulge size by galaxy type

Date: 2026-12-07

## Status

Proposed.

## Context

v21 gives every galaxy the same disc thickness (`thick` 0.08) and bulge size, whatever its type, and `thinAuto` (ADR 0083) makes the sharp layer 0.4 of that: with `thick` 0.08 it is 0.032 scale lengths, an axis ratio of 1:31 edge-on, thinner than real discs (thin disc h_z/h about 0.1; "superthin" late spirals 0.05–0.07; Sa and S0 0.15–0.2). A late spiral's bulge is a pseudobulge of about 0.1 scale lengths and an early one's a classical bulge of 0.3–0.5; every preset has Re about 0.2.

## Decision

With `typeAuto` ("Thickness and bulge size by type", 0 in the core, 1 on the page), the bulge fraction stands for the Hubble type:

- the disc's thickness is `thick · (0.6 + 2.5 · bulge)`, held to 0.6–1.8 (a bulge of 0.05 gives 0.058, 0.2 gives 0.088, 0.35 gives 0.12 for `thick` 0.08);
- the thin layer of `thinAuto` is 0.75 of that thickness instead of 0.4;
- the bulge's size is `bulgeSize · (0.5 + 2.5 √bulge)`: 1.1 for a bulge of 0.05, 1.9 for 0.3.

## Consequences

- The core is v21's.
- Not done: the elliptical's colour. Its old stars run from orange to cream over 1.6 scale lengths (`tintOf`), where real ellipticals are uniformly red with a gradient of 0.05–0.1 mag; a fix touches six call sites in each engine and is left for its own change.
- Not done: the Sérsic index, which already rises with the bulge fraction (n = 1 + 3 √bulge · flat), and the peanut bulge on the page.
