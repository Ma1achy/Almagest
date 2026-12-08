# 0115. Quasar flux and image maps by physics

Status: Proposed

## Context

v21 brightens a quasar image as the log of its magnification, with a flare of up to 4.2 times, and caps the deep field's image maps at |μ| ≈ 6.7 (`LENS_DET_MIN` = 0.15). A lensed point source's flux goes with |μ|, microlensing flares are of order 1.1–2.5 times, and arcs near a caustic stretch well past 6.7.

## Decision

With `lensAuto` (now "Natural lens (members, quasar, arcs)", 0 in the core, 1 on the page; ADR 0114 introduced it for cluster members):

- a quasar image's brightness is 0.1·|μ| (clamped to 0.15–1.6 as before) and its flare 1 + 1.2·exp(…), up to 2.2 times; both engines, `quasarImages` and `quasar_images` (the flag rides in the top bit of the view uniform's `quasar_mark`, so no layout changes);
- the deep field's image map floors the determinant at 0.05 (|μ| up to 20), in the map only: the Newton solve keeps 0.15 for stability (`lens_image_at`; `lensz.on` is 2 with the flag).

## Not done

Ring radius of the lens presets (no measurable target; "0.5–1 of the source size" is ambiguous and the presets are pinned to v21), and more than two images per deep-field dot: the sky solve is a primary image plus one counter-image, and a third would need a new search over the source plane and per-dot slots on both engines.
