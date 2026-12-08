# 0120. Ring radius and side images

Status: Proposed

## Context

v21's galaxy-scale lens presets draw the Einstein ring at 2.1–3 of the lensing galaxy's effective radius Re. Real lenses have θE of about 0.5–1 Re. And the deep field's lens solve gives a dot a primary image and a counter-image (ADR 0103) and magnified copies (ADR 0107), but a source inside the caustic of a lens with shear or ellipticity has four images.

## Decision

With `lensAuto` (0 in the core, 1 on the page):

- **Ring radius.** The page sets `lensR` of every `Lens:` preset but the cluster to 1.7 Re (`lensRingOverrides`, in `src/core/lens-ring.ts`, applied in `variantOverrides`; `PRESETS` stay v21's). The physical 0.5–1 Re cannot be drawn: at 0.9 units (1.3 Re) the host's bulge swallows the ring in a headless render, at 1.2 units (1.7 Re) the ring reads clearly, so 1.7 is the smallest ratio checked at which it does.
- **Side images.** `lensSide` (CPU, `lens-sky.ts`) and `lens_side` (WGSL) run the same Newton steps from the two points a quarter turn either way round the ring, `β ∓ rot90(α(β))`, and keep a root when the lens equation holds to `LENS_CONV` and it lies `LENS_SEP` from the primary image, from the counter-image when that is a root, and (for the second) from the first side image. Each dot gets two more blocks of slots (`SKY_LENS_SIDE`, `nImgDots` 7 not 5); a side image is kept with probability min(1, |μ|) at its own place, the dots conserving surface brightness. The two engines share the draw (index 12).

## Not done

Side images for the drawings (only the dots have them), and a true caustic test: a root that Newton does not reach from either seed is missed, so some quads show two images where they have four.
