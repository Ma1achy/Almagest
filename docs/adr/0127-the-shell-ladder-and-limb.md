# 0127. The shell ladder and the shell's limb

Status: Proposed

## Context

ADR 0123 spread the satellite's start radii, but the detection still reported v21's three biggest drops a side, with v21's strict test (a 45% drop over two bins, 1/250 of the stars in the bin) and a 0.35–1.3 rad opening from the 85th percentile of the polar angles. In the scene (`shellAuto`) the only strokes visible were the rims of the caps, circles about the infall axis, which a side view turns into straight vertical strokes across the stars; the flat arc in the disc's plane collapses to a smudge when the host is edge-on.

## Decision

With `dynAuto` (the same flag; nothing at 0 changes):

- **Up to eight shells a side**, in both detections (`detect` in `shells.wgsl`, `detectArcsCpu`); the `arcs` buffer is sixteen slots (`SHELL_ARC_SLOTS`), eight a side, read as before. The rung test is gentler (a 30% drop, 1/400 of the stars). On the test seeds this reports up to three a side where v21's test gave two or three: the ladder is limited by the rungs the stars fill, which the start spread (ADR 0123) and the star count set, not by the slots.
- **A wider opening**: the 95th percentile of the polar angles, clamped to 0.6–1.5 rad, so an edge reads as an arc and not a stub (`OPEN_PCT_AUTO`, `OPEN_MIN_AUTO`, `OPEN_MAX_AUTO`, mirrored as WGSL consts).
- **In the scene, a shell's limb is two meridians** at ±50° round the axis, on the sphere of the shell's radius, instead of the flat arc and the rim. A shell has no edge at its opening; the meridians curve concentrically from any camera and do not flatten for an edge-on host. Stroke width 0.9 (v21 0.7). The flat v21 image (`shellAuto` 0) keeps one arc in the plate's plane.

## The long integration's offset

The GPU test's allowance for a long integration (positions' p99.9 within 0.05 px) is now twice that for any case over 4,000 steps, not only the 6,000-step one. Measured, with identical shell lists on both engines: 3,500 steps 3.1e-2 px (median 2.0e-3), 4,500 steps 5.2e-2 (median 3.5e-3), 6,000 steps 8.0e-2 (median 6.2e-3): the f32 differences between the engines grow with the steps, smoothly, with no outlier, so the 4,500-step case is the same effect and not a defect. Against `main` the shared cases agree to the digit.

## Not done

Shells drawn from more than the histogram's peaks (a ladder finer than the bins), and a limb with a brightness profile.
