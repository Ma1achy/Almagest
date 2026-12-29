# 107. The lens is applied once, to what lies behind it, and keeps surface brightness

Date: 2026-12-07

## Status

Proposed. Amends ADR 0102 (the foreground stars) and ADR 0104 (the companions). Rides on `lensField`.

## Context

An audit of the lens work against real lensing found three faults of the engine's own.

1. v21 shears every deep-field drawing round a massive foreground galaxy (`massive`, L902) as a stand-in for a lens it does not solve. With `lensField` the real lens bends every vertex of the same drawing (ADR 0101), so it was bent twice, and a galaxy's drawing disagreed with its own dots, which only the real lens moves. The stand-in's shear is also large (γ about 0.19 at 200 px) against a real weak lens (about 0.03 at ten Einstein radii).
2. ADR 0102 lensed the foreground stars by their depth, and ADR 0104 the companions. Foreground stars belong to our own galaxy, in front of any cosmological lens, so the lens-to-source distance is zero and they are not bent at all. A companion is a satellite at the host's own distance, the lens plane, so it is not lensed either; ADR 0104 gave it about a tenth of the lens.
3. A lensed dot was moved to its image but drawn once. Lensing conserves surface brightness: an image magnified by |μ| covers |μ| times the area, so it needs |μ| times the dots to look as dense as its source. An arc magnified 5–20 times was 5–20 times sparser than its source.

## Decision

- With `lensField` and `lensOn` the drawings are not sheared by `massive`: the lens alone bends them (`galaxyRows`, `rows_sky`).
- The foreground stars are not lensed (`fgStar`, `sky_fg`; the lens binding leaves the `sky_fg` group), and a companion carries no lens share (`VectorRow.lensK` is no longer set; the warp path stays for a drawing that does lie behind the lens plane).
- A dot has `SKY_LENS_EXTRA` (3) more slots after the primary and counter-image slots. Slot `n` holds a copy when `floor(|μ| + u) ≥ n` (so the expected number of images is |μ|, up to 4 in all), and the copy is the lens image of the source point moved by up to 0.6 of the galaxy's mean dot spacing (`0.6 · appR / √np`) in each axis. `u` and the two jitters are the dot's own counter-based draws 12–14, so the engines agree. |μ| is the determinant of the image map A⁻¹ that `lens_image` already returns.

## Consequences

- The core is v21's: all three apply only when `lensField` is on, which is 0 in the core.
- The dots of the Einstein-ring preset go up by about 1.2 to 1.5 times at the home and zoomed-out views, the cluster's by about 1.5 to 1.9 times.
- Capping the copies at three holds an arc to at most four times the source's density. It is a cap on cost, not physics: a highly magnified arc is still sparser than a real one.
- A demagnified image (|μ| < 1) still keeps its dot; thinning it to |μ| of its dots would conserve brightness there too and is not done.
- The foreground stars and companions are no longer lensed, so ADR 0102's "foreground stars behind the lens are bent too" and ADR 0104's companion lens are withdrawn.
