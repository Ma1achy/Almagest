# 0126. A quad finds four images, and a ring reads at 1.0 Re

Status: Proposed

## Context

ADR 0120 gave a lensed dot side images and set the ring at 1.7 of the host's effective radius. A probe against an f64 grid of Newton starts (the "Lens: a quad" preset, 300 sources within 0.3 θE of the centre) showed the solver missing images: for sources with five roots (four bright and the central one) it found all four bright ones in 3 of 38 cases. A source near the centre has β and α(β) both small, so the seeds `b − α(b)` and `b ∓ rot90 α(b)` all start near the lens centre, not on the ring where the images lie. The drawings had no side images, and the ring could not go inside 1.3 Re because the drawn host swallowed it.

## Decision

With `lensAuto` (0 in the core, 1 on the page):

- **Seeds from the primary image.** `otherRoots` (CPU, `lens-sky.ts`) and `lens_other_root` (WGSL) take the roots other than the primary in a fixed order, seeding Newton (10 steps) from v21's counter seed, from straight across the ring (−θp) and from a quarter turn either way round (±rot90 θp); a root is kept when the lens equation holds to `LENS_CONV` and it is `LENS_SEP` from the primary and from the roots kept before it. Index 0 is the counter-image, 1 and 2 the side images. Measured on the same probe: 34 of 39 five-root sources now give four images, and the three-root sources keep their two. Without `lensAuto` the counter-image is v21's single seed, unchanged.
- **Drawings at the side images.** A lensed drawing's rows are four blocks (primary, counter, two side images) instead of two; the row's root number goes in `w.y` and `WarpKind.lensCounter` puts every vertex at that root (`lensRoot`, `lens_root`), dropping the vertices that have none.
- **Ring at 1.0 Re.** The page sets `lensR` to 1.0 `re` (was 1.7) and thins the host to 2500 stars: real rings are found after subtracting the lens galaxy's light, and the drawn host's own stipple is the glare. Headless renders of the ring preset: at 1.0 Re with 9500 host stars a solid blob, with 2500 a dark band round a lighter interior (about 0.7 units across, 1.19 before).

## Not done

The quad preset's ring at 0.6 Re is small and reads as a blob with a notch; more than four images (a cusp's fifth bright image) and the central image are not drawn.
