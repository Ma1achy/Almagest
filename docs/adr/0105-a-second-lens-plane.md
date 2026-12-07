# 105. A second lens plane

Date: 2026-12-07

## Status

Proposed. Rides on `lensField` (ADR 0097, 0102).

## Context

The deep field's lens was one plane. ADR 0102 gave each object its share of it by depth, and ADR 0103 its second image; a real field can have two lenses in line (a group in front of a cluster), where the ray is bent by one and then, from where that puts it, by the other.

## Decision

A second plane behind the first (`lens2R` > 0, with `lens2X`, `lens2Y` its offset across the plate in lens units, and `lens2Z` its depth behind the lens plane, 5–200 px). It is one cored round halo at the field's strength, with no shear (the shear stays the first plane's).

The lens equation is traced plane by plane, from distances measured from the camera (the lens plane at `CAM_D` = 30, a source at view depth z at `CAM_D − z`, the second plane at `CAM_D + lens2Z`, the far field at `CAM_D + 240`). With α₁ the first plane's deflection for the far field (the existing `deflectF · f`) and α₂ the second's:

- a source at distance D_s feels the first plane by `kz`, as before (`lensDepthK`, D_ls/D_s over its far-field value);
- the ray reaches the second plane at `x₂ = θ − (D₁₂ / D₂) · α₁(θ) / s_far`, with `s_far` the far field's `D_ls/D_s`;
- the second plane adds `(D₂s / D_s) / s₂_far · α₂(x₂)`, where `s₂_far` is the same ratio for the far field and the second plane;
- a source in front of the second plane (D_s ≤ D₂) feels the first alone, so it is bit for bit the single-plane image.

`kz` stays the one number every caller already carries: D_s is recovered from it (`D_s = CAM_D / (1 − kz · s_far)`), so the dots, the per-vertex warp, the foreground stars and the companions need no new plumbing. The whole trace is inside `sky_deflect` (WGSL, with `plane_deflect` summing a range of the halo table) and its twin `lensSetup` in `src/fallback/kernels/lens-sky.ts`; the damped Newton solve, its finite-difference Jacobian and the counter-image seed use only the total deflection and are unchanged. The uniform's two pad words become `n2` and `db`, and its halo table grows to 16 (12 for the first plane, 4 for the second).

## Consequences

- The core is v21's: `lens2R` is 0, and `lensField` is 0 in the core.
- The second plane is behind the first only. One in front would give a source between the camera and the lens plane a lens it does not have today; the depth factor `kz` is 0 there, so it could not be recovered. Not done.
- Two planes can give a source more than the two images the solve finds (the primary and the counter-image): a source near both planes' caustics can have four or more. The solve starts from β ± α(β) and finds at most those two; further seeds are not done.
- The subject galaxy and a merger are still lensed by the M9 triangle map (ADR 0008) alone, not by the second plane.
- A unit test traces the same equation in f64 and holds the kernel's images to it (`tests/unit/lens-stack.test.ts`); the GPU-versus-CPU sky test has a stacked case.
