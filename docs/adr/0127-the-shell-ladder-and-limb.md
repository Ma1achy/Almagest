# 0127. The shell ladder and the shell's limb

Status: Proposed

## Context

ADR 0123 spread the satellite's start radii, but the detection still reported v21's three biggest drops a side, with v21's strict test (a 45% drop over two bins, 1/250 of the stars in the bin) and a 0.35–1.3 rad opening from the 85th percentile of the polar angles. In the scene (`shellAuto`) the only strokes visible were the rims of the caps, circles about the infall axis, which a side view turns into straight vertical strokes across the stars; the flat arc in the disc's plane collapses to a smudge when the host is edge-on.

## Decision

With `dynAuto` (the same flag; nothing at 0 changes):

- **Up to eight shells a side** in the `arcs` buffer (`SHELL_ARC_SLOTS`, sixteen slots); under `dynAuto` they come from the analytic ladder below, not from histogram peaks (a first version tested v21's peaks with a gentler rung, a 30% drop and 1/400 of the stars, and reported at most three a side).
- **A wider opening**: the 95th percentile of the polar angles, clamped to 0.6–1.5 rad, so an edge reads as an arc and not a stub (`OPEN_PCT_AUTO`, `OPEN_MIN_AUTO`, `OPEN_MAX_AUTO`, mirrored as WGSL consts).
- **In the scene, a shell's limb is two meridians** at ±50° round the axis, on the sphere of the shell's radius, instead of the flat arc and the rim. A shell has no edge at its opening; the meridians curve concentrically from any camera and do not flatten for an edge-on host. Stroke width 0.9 (v21 0.7). The flat v21 image (`shellAuto` 0) keeps one arc in the plate's plane.

## The long integration's offset

The GPU test's allowance for a long integration (positions' p99.9 within 0.05 px) is now twice that for any case over 4,000 steps, not only the 6,000-step one. Measured, with identical shell lists on both engines: 3,500 steps 3.1e-2 px (median 2.0e-3), 4,500 steps 5.2e-2 (median 3.5e-3), 6,000 steps 8.0e-2 (median 6.2e-3): the f32 differences between the engines grow with the steps, smoothly, with no outlier, so the 4,500-step case is the same effect and not a defect. Against `main` the shared cases agree to the digit.

## The analytic ladder (amended)

A star released at rest at radius a turns round at a, at the radial half-period `P(a) = 2 ∫₀ᵃ dr / √(ln((a² + rc2) / (r² + rc2)))` in the potential ½ ln(r² + rc2). At time t the m-th turning point has been reached by the stars with m · P(a) = t: a shell stands at each such apocentre a_m, on the side x < 0 for odd m and x > 0 for even m (the stars start on +x). The radii are known from the time alone, a ladder R_m with P(R_m) = t/m (`shellRungs`, solved by bisection in f64 and passed to both engines as sixteen f32 in the `SSim` uniform, with the first m). Checked on the test seeds, the shells the histogram found sit on these rungs, on the side of their parity, to 0.03.

The 64-bin histogram (0.066 wide) cannot resolve rungs closer than about 0.13, that is below r ≈ 2, which is why v21's detection, and the first version here, stop at 5–7 shells. Under `dynAuto` the detection tests the rungs instead (`detectRungsCpu`, `detect_rungs` in `shells.wgsl`):

- **A rung is a shell when the starts supply it**: at least 3% of the stars (`SUPPLY_PCT`) started within 0.1 (`SUPPLY_W`) of its radius. The start radius is kept in the fourth word of each position (written by `init_shell`, never overwritten by `integrate`; 0 without `dynAuto`), so the list is the counter RNG's own and cannot flip with the f32 drift of the integration. A first version tested the crest in the final positions (the stars in 0.05 inside the radius against the span before it, 1.25 times the plain share and two sigma above it); it found the same shells but the GPU and the CPU disagreed on a borderline rung in one of eight cases, one star across a window edge, and so the list was not a twin.
- **The opening** is still the 95th percentile of the polar angles of the stars within 0.12 (`RUNG_OPEN_WIN`) of the rung on its side, clamped to 0.6–1.5 rad.
- On the test seeds this reports 6–8 shells at the default 6000 stars, and 12–14 at 12,000 stars over twice the time (`shellTime` 140).

## The limb (amended)

A thin shell is brightest where its surface is seen edge-on, which from the side is near the cap's tip on the axis, and falls toward its opening, where it faces the viewer. The camera turns round the shells (they are built once, in the galaxy's frame), so the limb of one view cannot be baked into the curves; the profile along the arc is: each stroke (the flat arc, or each meridian) gets an overlay of the same row on its middle half, 1.5 times as broad and at 0.8 alpha, so the ink peaks at the tip and the ends keep the stroke's own width. It is the shared curve builder, so both engines draw it. (Cutting the stroke into a broad middle and thinner, fainter ends was tried first and drew the shells almost out in a headless render: each piece restarts the stroke's pattern and a short piece lays little ink.)

## The limb of one view (amended again)

The limb now follows the camera, without rebuilding the shells. A meridian carries its full stroke and three overlay windows of 21 of its 41 points (starting at 0, 10 and 20), all at the same width and stroke row, whose alphas are the view tier's: the line of sight in the galaxy frame is `rotInv((0, 0, 1))`; for each meridian the limb index j* is where n·los changes sign along it (n the unit normal of the shell sphere at the point), or its smallest |n·los| if it never does; the alpha of window q is `LIMB_A_MAX · sqrt(ε / (|n·los|min + ε)) · tent(j* − centre_q)`, with ε = 0.08 softening the singular 1/sqrt edge, j* clamped to the windows' centres (10, 20, 30) and a tent of half-width 10 points. A view that looks along a meridian lights none of its windows fully; one that grazes it lights the window at the crossing. The CPU writes the alphas into the curve records (`cf`), the GPU into the curves buffer (`RibbonPass.setCurveAlphas`), before the view's projection, so both draw the same windows; no ribbon is rebuilt when the camera turns.

In a headless CPU render of the Shell galaxy at two views (incl 70 az 0, and incl 35 az 60) the broader ink moves with the view, but it is a faint-stroke overlay: it reads as a grey, fuzzier patch on the shell, not a bold bright edge.

## Not done

A bright limb for the single view in the flat (v21) image, which has no camera.
