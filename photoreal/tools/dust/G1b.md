# G1b · GalaxyPotential in the renderer

**Leave `USE_GALAXY_POTENTIAL` off** in `src/photometric/physics/galaxy-model.ts`.
The enabled version opens the spiral and concentrates the resolved disc. The
S5 window is too opaque and the merger tail age contrast fails. No anchor,
catalogue hash or tolerance was replaced. Unit metadata and the physical
camera readout use the potential in both modes.

## Contract and assumptions

- Keep R_d = 0.55 u. Each isolated emitter, including both merger
  progenitors, uses its own seed and assigned r-band luminosity. The
  primary supplies the scene readout. Existing flow maps, simulation scale,
  starburst gain, camera paths and survey distance in Mpc are unchanged.
- Use B/T by mass and add L/M before solving for total mass. The provisional
  solar-metallicity FSPS bins have log10 ages 10 (bulge), 9.5 (disc) and 8.1
  (recent). Recent disc mass fraction is 0.025 times knots, gas mass is
  0.25 times disc stellar mass times knots. These are G2/G3 placeholders.
  The existing component luminosity shares still set the light distribution.
- Use the seeded spiral prior through B/T = 0.5 and seeded Moster from 0.6.
  Smoothly interpolate log halo mass across the transition to avoid a
  discontinuity during a scrub. G1a supplies concentration, spin and shape.
- Keep gas at 1.7 R_d and the catalogue dust envelope at 1.25 u. The old
  local dust proxy retains its own 1.08 u envelope. Both stellar sampling
  and the camera density use 0.55 u. The thick disc retains its 1.18 ratio.
- The spiral has its own pattern at 3 R_d. The bar has corotation at 1.2
  times its semi-major axis. Interpolate in log R for both frequencies and
  their inverse crossings. Convert the normal streaming velocity to Mach
  with 10 km/s and the existing population clock to 20 Myr per tick. The
  spur shear uses κ/Ω. Worker lookups need only structured-cloned tables.
- The outermost bar ILR sets the x2 semi-major axis, CR the inner ring and
  OLR the R1 or R2 ring. Unbarred and unrestricted custom rings retain
  their placement. The fallback for an incomplete resonance set is G0.
  For seed 1300 the three radii are 0.295, 1.416 and 2.416 u.
- **UI port** — bind the slider in the main branch schema to optional
  `pitchOffsetDeg` (−50 to +50°, step 0.5°, default 0). The angle is the
  swing prediction at 2 R_d plus this offset, limited to 4.5–58°. Keep
  `pitchDeg` as the old absolute input. For a v2–v5 link without an offset,
  subtract the predicted angle once on load. The offset wins on subsequent
  loads. V1 conditioning, vote winding and explicit random pitches are
  absolute inputs too. Fresh built-in discs use the swing prediction.

## Physical checks

| Seed | M_* (10¹⁰ solar) | M₂₀₀ (10¹² solar) | kpc/u | v_flat (km/s) | v₂.₂/v_flat | V_disc/V₂.₂ | Pitch |
|---|---:|---:|---:|---:|---:|---:|---:|
| 628 | 5.17 | 1.94 | 8.45 | 192.4 | 0.941 | 0.630 | 27.86° |
| 1300 | 5.43 | 1.38 | 7.12 | 193.1 | 0.991 | 0.648 | 26.25° |
| 891 | 6.27 | 1.38 | 10.69 | 196.0 | 0.980 | 0.544 | 26.52° |

Flat speed averages 5, 6 and 7 R_d. The three M2 residuals are −0.003,
+0.001 and +0.029 dex. At the spiral preset's fixed activity and B/T,
31 logarithmic stellar masses from 10⁹ to 2 × 10¹¹ solar masses crossed
with seeds 0–31 give OLS slope 3.55, bias −0.169 dex and RMS 0.296 dex
against log M_b = 3.85 log V_f + 1.99. The seeded population misses the
0.1 dex target. Investigate gas fractions and covariance of size, halo
mass and concentration before interpreting the unscattered G1a result
as a population fit.

## G0 to enabled G1b

Same cameras, exposure and optical-depth tap as [G0](G0.md). These are
fresh captures on c717d0e and the candidate, respectively.

| GPU | G0 | G1b |
|---|---:|---:|
| Face-on central τ_V | 1.658 | 1.828 |
| Radial scale / R_d | 2.957 | 2.237 |
| Monotone beyond R_d | no | yes |
| Arm/interarm | 2.319 | 2.453 |
| Arm σ_ln τ | 0.838 | 0.875 |
| Edge-on lane median/mean | 0.939 | 0.948 |
| Edge-on column above 3 h_d | 14.05% | 14.33% |
| High coverage | 29.86% | 24.12% |
| Connected share | 99.88% | 99.80% |
| S5 A_V e-fold | 2° | 3° |
| S5 lane median/mean | 1.147 | 1.067 |
| High column, 84° / 87° / 88° | 59.46 / 34.62 / 19.31% | 51.71 / 25.98 / 16.05% |

| Catalogue | 628 G0 → G1b | 891 G0 → G1b |
|---|---:|---:|
| kpc/u | 7.13 → 8.45 | 7.32 → 10.69 |
| R_d / h_* | 7.92 → 7.86 | 7.25 → 7.61 |
| h_d / h_* | 0.350 → 0.346 | 0.290 → 0.293 |
| Central τ_V | 1.696 → 1.861 | 5.828 → 6.810 |
| Radial scale / R_d | 3.01 → 2.23 | 1.96 → 2.10 |
| Arm/interarm | 2.35 → 2.48 | 1.66 → 1.94 |
| Packed budget error | 0.00098 → 0.00021% | 0.00075 → 0.00027% |

The catalogue profiles remain non-monotone. Good packing closure measures
redistribution within each catalogue. The pre-redistribution budget itself
still depends on cloud placement. G2 needs an independent gas column and
dust budget, especially for seed 891 and the S5 sightlines.

## Visual review

The face-on and HST views have more open, brighter knots and larger dark
gaps. The coherent two arms are plausible for [M51](https://science.nasa.gov/asset/webb/infrared-universe-whirlpool-galaxy-m51/),
but the shorter visible wrap and sparse interarm filaments look less like
[NGC 628](https://science.nasa.gov/asset/webb/webb-and-hubbles-views-of-spiral-galaxy-ngc-628/).
The vote-conditioned GZ2 spiral keeps its tighter winding. Its lower dust
lane is more distinct. The edge-on lane stays continuous, with fewer blue
stars above it. S5 is broader and more uneven.

The extra plan view shows a clearer pair of bar-end joins and curved dark
lanes like [NGC 1300](https://science.nasa.gov/asset/hubble/spiral-galaxy-ngc-1300/).
The enlarged nuclear feature is still partly buried in the bright bulge.
It lacks the distinct star-forming annulus of [NGC 1097](https://science.nasa.gov/image-detail/c67-1/).
The outer ring is faint against the arms. The inclined golden alone would
be a poor way to judge the resonance locations.

## Verification

The enabled golden check against e5b3a1ac8db1 failed. Of 104 taps, 14
were identical and 90 failed, with zero PSF failures. All 26 resolved
states differ only by the added pitchOffsetDeg key. The diff's numerical
failure lists are non-empty for 76 taps in 19 scenes, the same counts as
G0. The remaining 14 failures came solely from state drift.

| Display SSIM vs anchor | G0 | G1b |
|---|---:|---:|
| Face-on | 0.9711 | 0.5497 |
| Barred | 0.9704 | 0.7671 |
| Edge-on | 0.9291 | 0.8065 |
| HST | 0.9626 | 0.6397 |
| S5 | 0.8373 | 0.7663 |

With G1b enabled, 12 of the 227 pre-existing tests failed. Five pin
catalogue fields or hashes, four pin pre-D1 dust integrals, one pins IR
per mass (−0.29%), one measures S5 at ±4° (4.01 mag against 1.5–2) and
one checks the merger tail mean log age (9.016 against >9.047). The
latter samples different stars under the unchanged flow map. Revisit
population ages and the camera sightline before enabling G1b.

## Reproduction

Use the [G0](G0.md) Python environment and working directory. Set the
switch before building, then keep the package untouched during capture.

```sh
J=$HOME/Documents/Galaxy-JEPA/.worktrees/s0-splats
D='$LAB/galaxy-splat-scratch/g1b'
export TMPDIR='$LAB/tmp'
"$J/.venv/bin/python" -IB tools/dust/metrics.py "$D/repeat" --morphology
"$J/.venv/bin/python" -IBu "$J/tools/realism_loop/golden.py" check --web-root "$PWD"
```

The local before/ and after/ directories contain metrics.json, profiles.png
and the raw GPU readbacks. The enabled runs used the metrics script with
the extra morphology jobs now available via --morphology. The sheets
after/arms.png and after/dust.png show anchor | G0 | G1b. GZ2 spiral
(seed 4678) has no registered anchor. See golden.log and enabled.log for
the full enabled failures and population.ts for the scatter diagnostic.

The final switch-off batch (off/) reproduced all 11 common G0 views
pixel for pixel, including the 1920 × 1080 close-ups. All 11 raw
optical-depth planes were byte-identical. See control.txt and the extra
face-on comparisons in after/bar.png. The eight galaxy-wiring tests
exercise the enabled model regardless of the default switch.

Typecheck, validation of 30 WGSL files, 235 unit tests and the production
build passed in order with the default switch off. The first run passed all
assertions but Vitest timed out reporting a worker update. The successful
rerun used a temporary 10 ms yield between tests, removed before commit.
Vite warned about chunk size. See gates-yield.log.
