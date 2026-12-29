# ISM round 6

The structure change in 796834ca reproduces the barred scale of 4.442411 kpc per unit and both gas catalogue hashes. The new hashes include the revised molecular sites and dust geometry. Both windings use the structure model's curved bar spine. Arm spurs have stratified launch radii, seeded scatter and a smooth decline in capture strength toward their ends.

## Morphology

I inspected nine iterations against central BVI cutouts from [PHANGS-HST at MAST](https://archive.stsci.edu/hlsp/phangs/phangs-hst) (NASA/ESA HST, STScI and PHANGS). I derived a local colour excess from the images. This measures stellar population gradients and projection as well as dust.

For each band, smooth flux at 30 and 300 pc Gaussian sigma. Subtract the broad B−I colour from the fine one. Take 360 radial cuts sampled every 10 pc. Measure half-prominence widths with minimum height 0.05 mag, prominence 0.07 mag, width 40 pc and separation 120 pc.

| Field | Adopted distance (Mpc) | Median width (pc) |
| --- | ---: | ---: |
| NGC 1365 | 19.57 | 137 |
| NGC 4535 | 15.77 | 112 |
| NGC 3627 mosaic | 11.32 | 159 |
| Spiral, merge → round 6 | 15.77 | 198 → 250 |
| Barred, merge → round 6 | 15.77 | 175 → 235 |

_NGC 628 is held out for evaluation, so its row was removed from this table (19 Dec 2026). The other fields are unchanged._

Reference cuts use the central 2400 pixels per side, binned 4×4 with gaps masked, F438W, F555W and F814W. Sample in the sky plane from 300 pc to the smaller of 4.2 kpc and 48% of the frame width. Render cuts use the same 900² camera for both revisions, approximately 0.20 arcsec per pixel, 1.2–4.2 kpc in the disc plane at 44.7° and 24° respectively. The apertures differ between data and models. These are feature statistics across the field, including interarm peaks.

The bar lanes connect more clearly and fewer isolated scratches remain. **The colour width target remains open.** Narrow optical depth peaks alone do not guarantee narrow colour structure. Median projected extinction peak widths rose from 72 to 80 pc and 59 to 87 pc respectively (0.85 px smoothing, 0.3 mag height, 0.4 mag prominence, 20 pc minimum width). The compact H II test finds 68% of intrinsic line light within 300 pc of elongated diffuse molecular sites, versus 21% after a quarter turn at fixed radius.

## S5 and editing

At 68° the former 2.4 m Ideal Auto pupil implied about f/0.0016. The shutter hit its short limit and a fixed 0.19 arcsec significance aperture suppressed the field. Limiting the pupil to the grid-tracking lens (about f/1.28 here) and scaling significance with diffraction restores the centre from 0.31 to 69.57 against 70.1 ± 6. The broad strip rose from 18.31 to 123.47. Its display reference changes from 84.7 to 124 with the same tolerance. The test also checks foreground V extinction independently of the display.

Alternating production builds with tools/perf/ism-edits.mjs gave median edit times of 98 → 90 ms at desktop size and 75 → 73 ms at phone size (21 edits per build per viewport on the same Mac). Host load varies. These timings do not establish real phone performance or frame-rate editing.
