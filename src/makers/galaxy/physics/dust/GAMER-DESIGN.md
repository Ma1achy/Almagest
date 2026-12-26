# GAMER dust in Almagest: design (2026-12-16)

**Superseded in part.** Each band now has two sums and peaks on lines, T = (floor² + z1² + z2²)^(-α/2); finer bands are read at a shifted place. See gamer.ts and section 14 of physics/spectrum/DESIGN.md. The text below describes the earlier single sum.

Owner decision: GAMER (Groeneboom & Dahle 2014, ApJ 783 138) is the dust shape. Implement what GAMER needs, calibrated from data. No partial blends, no eyeballed constants.

## What exists, and why GAMER never showed

- Every dust path assumes a lognormal field built as a product of per-octave multipliers, read from a baked, periodic 64³ tile:
  - `dust_field` (march);
  - `dust_field_band_g` / `dust_s2_band_g` (gas-map density: `dust_density`, `dust_clumped`, `gas_emission`);
  - `dv_log_variance` and the median bias (march cloud hits);
  - the raster's `dust_sample` (`t_turb3d`, packet dust).
- Unresolved structure is carried as a lognormal log-variance residual (s2).
- dust-lanes (e85d9bc1) put GAMER into one tile channel: a two-frequency inverse sum blended at noise-fit's p_inv ≈ 0.06. That was the fitted value, but it is not a measured mixing fraction (noise-fit REPORT: it depends on floor, prior and smoothing, at 95–771 pc beams). So the renders stayed lognormal haze.
- The vertical stripes are not from the noise. With procedural noise (d2fc8e0d) the Sun render still shows ×60 column peaks at 38, 142 and 213 px. They come from the march or packet paths and are tracked separately.

## The model (GAMER eq. 3 and its components)

Ψ(x) = A_arm · D(z, r) · Φ(x)

- **A_arm, D: amount and placement.** These come from our physics: the gas maps, `dust_phases`, the sech² layers, D/G(Z), shock residence for the upstream offset δ, diffuse and clumped channels, and R_V. GAMER's analytic A and D are replaced by these, so it is one model across galaxies.
- **Φ: structure.** GAMER's fractal sum, inverted.
  - s(x) = Σ_k a_k P_k(R_k (x_twirl) f_k + o_k), with a_k = f_k^-ν.
  - P is gradient noise on per-octave random rotations and offsets: a procedural hash, no tile, no lattice period.
  - z = s / σ_s(total), standardised by the **full** spectrum variance (a fixed constant per parameter set). It is **not** a running rms, which would rescale the coarse field as octaves fade (popping).
  - Φ = T(z) / E[T], with T(z) = (floor² + z²)^(-α/2) (inverse family, Θ = 1/x). The same transform convention noise-fit used, so its tooling applies.
- **Twirl (GAMER τ):** domain shear along the flow from the existing rotation-curve backtrace (`dust_frame`), with |τ| = 0.368 + 0.647·strain (noise-fit tau_strain, LOO-validated). The sign comes from the winding.
- **Shift (GAMER δ):** from the shock-residence model only. noise-fit's δ failed LOO.

## Level of detail: exact prefiltering of a nonlinear field

Because s is linear, split it at the pixel footprint:
- z = z_r + z_u;
- z_r is the resolved octaves, evaluated;
- z_u is the unresolved octaves. That sum of many independent octaves is near-Gaussian, with known variance σ_u²(footprint) from the spectrum.

The correct footprint-filtered density is the conditional expectation

  Φ_f(x) = E[T(z_r + z_u)] / E[T] = G(z_r, σ_u) / E[T].

- G is a 1D Gaussian convolution of T, tabulated as a 2D LUT (z_r, σ_u). It is computed on the CPU at init and uploaded.
- This conserves the mean exactly at every footprint (no popping, no dust mass change with zoom).
- Filaments sharpen continuously as you zoom in.
- It replaces both the lognormal s2 closure and the median-bias hack.
- Nested-footprint ratios (march cloud detail, fine/coarse) become G(z_r,fine, σ_u,fine) / G(z_r,coarse, σ_u,coarse).

## One function, every path

- New `dust-gamer.wgsl` plus a CPU twin in `makers/galaxy/physics/dust/gamer.ts`:
  - `gamer_sum(world, footprint) -> vec2f(z_r, sigma_u)`;
  - `gamer_ln_phi(zs, band) -> f32`.
- `dust_field`, `dust_field_band_g`, `dust_s2_band_g`, `dv_log_variance` and the raster `dust_sample` all call it or are deleted.
- Removed: the tile bake (`dustTileLogFields`, `DUST_TILE`, `t_turb3d` / `dust_tile` bindings), CHANNEL_SIGMA, the inverseWeight blend and the median-bias code.
- Per-phase contrast (diffuse vs clumped variance budgets) becomes per-phase α and floor, set by calibration; they share one z field, so structures stay coherent between phases.

## Calibration: a new forward library on our own twin

noise-fit's relations.csv for α, ν and L applies only to its library (2D, linear k = 1..12, its PSF). Its library also failed the Milky Way small-scale test. So:

1. Run a CPU forward library with the gamer.ts twin:
   - 3D field;
   - twirl at the measured strain;
   - projected through the sech² dust layer (Milky Way and external geometry);
   - smoothed to each survey beam.
2. Targets:
   - external discs: noise-fit per-bin statistics (σln(R), β, tail, perimeter/area, coherence), from statistics.csv and the matched beams;
   - Milky Way: the local Edenhofer and Planck spectral indices and perimeter/area. These are pass/fail, and the library must land inside them.
3. Free parameters: ν, α, floor, the octave schedule (GAMER linear k0 + fs·k vs geometric down to the pixel; the Milky Way small-scale test decides), and the outer scale L as a function of size (logL_logSize).
4. Parameters are then functions of galaxy properties (R/R25, strain, Σ★, size) where the LOO gain is real. Elsewhere they are constants with stated uncertainty. Never keyed by galaxy name.

## Speed

- s is linear, so the octaves coarser than a brick are baked into the brick octree as z_coarse plus its variance.
- Only the sub-brick octaves are evaluated procedurally per sample, then G is applied. That replaces dust-march2's largest cost (octave evaluation) with one brick read, a few octaves and one LUT read.
- Budgets: first update < 100 ms, settled < 1 s desktop; < 2 s iPhone. Never lower quality.

## Base

- Merge arch/dust-gas-rules (7107d871, mw-locks) with arch/dust-volume-noise (dust-march3, when it lands) into arch/gamer-dust.
- Freeze the contract `dust_field(world, footprint) -> unit-mean multiplier` so march work stays independent.
- d2fc8e0d (my first patch) is a throwaway probe. Revert it once the real implementation lands.

## Acceptance

- Unit:
  - CPU/GPU twin parity;
  - E[Φ] = 1 ± 0.5% at every footprint;
  - zoom sweep: column mass constant ±0.5%, no frame-to-frame popping;
  - one-point PDF and power spectrum of the twin match the fitted targets;
  - the single-octave rms is measured, not asserted (it is 0.270, not 0.2).
- Look: filament network visible at every zoom, lanes following arms, and no column period > ×5 (column_period.py) from the dust field.
- Specs: milky-way, dust, ism, field, stellar, observe, film-bag. No lock or bound loosened.
- Timings as above.
