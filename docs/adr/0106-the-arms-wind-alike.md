# 106. The arms of a galaxy wind alike

Date: 2026-12-07

## Status

Proposed.

## Context

A grand-design spiral is an m = 2 density wave: the galaxy looks the same turned half a circle, and in a barred galaxy the two arms leave from the opposite ends of the bar. v21 lays the arms out half a turn apart (2πk / arms) but draws each arm's pitch independently (`1 + 0.28 · vary · gauss`, about ±17%). Arms are logarithmic spirals, so the difference in winding grows with radius. Over 200 seeds of two-armed galaxies, at R = 1.5 the second arm is a median 54° from exactly opposite the first (Grand design; 37° for Barred spiral), more than 45° off in 59% of seeds, and by the edge of the disc (R = 2.0) the 90th percentile is about 150°: both arms on one side, which a two-armed spiral does not do.

## Decision

With `armsAuto` ("Arms wind alike", 0 in the core, 1 on the page) every arm after the first takes the first arm's pitch, with a small difference of its own (4% × `vary` at one sigma, about 2%), and the per-arm phase wobble is halved (0.18 × `vary` rad instead of 0.35). The arms' other variation (strength, ends, wiggle) and the draws that make it are unchanged, so the same seed gives the same galaxy otherwise. It applies to every arm count.

## Consequences

- The core is v21's: `armsAuto` is 0 there, and the variation record is identical.
- At R = 2.0 the second arm is under 15° from opposite in the median and under 35° at the 90th percentile, and the worst of 200 seeds is about 50° (the tail of the remaining wobble), against v21's 150° at the 90th percentile (`tests/unit/arms-opposite.test.ts`).
- Real arms are not perfectly symmetric (lopsided galaxies, a neighbour's tug); the remaining spread keeps some of that.
- Not changed: the pitch of the first arm, so the type's pitch angle (`pitch`) still sets how tightly the galaxy winds.
