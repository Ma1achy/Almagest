# Cosmic rays and detector artefacts

The photoreal detector (`photoreal/src/shaders/photometric/sky-and-lensing/detector.wgsl`)
draws charged-particle hits only when the user picks the `cosmic` overlay. Surprise
and catalogue (Galaxy Zoo vote) scenes never switch on `trail`, `ghost` or `cosmic`;
they consume the same random draws as before, so seeds downstream do not shift.

## One still scene is one exposure

Read noise, shot noise and particle hits are seeded by the exposure, not the display
frame: `exposureSeed()` in `photoreal/src/photometric/observe/detector.ts` hashes the
device, quantised pointing and zoom, exposure time, aperture, focal length and bands.
The session no longer re-renders an idle view, so a static view does not shimmer.
`freezeDetectorNoise` keeps the last realisation through camera moves; `detectorFrame`
pins one for reproducible measurements. Satellite trails are seeded by the scene seed
and ghosts are a deterministic pupil image, so neither depends on the display frame.

## Rate

`opt3.x` is the particle rate per native pixel per second: flux × pixel area.

| Detector class | Flux (cm⁻² s⁻¹) | Basis |
| --- | --- | --- |
| Space CCD (HST ACS, WFC3/UVIS, Euclid VIS) | 1 | ACS/WFC on-orbit rate, about 1 to 1.5 events cm⁻² s⁻¹ |
| Space IR arrays (JWST, Roman, WFC3/IR) | 4 | L2 galactic cosmic rays, about 4 to 5 cm⁻² s⁻¹ before shielding losses |
| Ground CCD (SDSS, DECam, HSC) | 0.025 | sea-level muons, about 1 cm⁻² min⁻¹, plus local radioactivity |
| Retina, MCP, bolometer | 0 | no stored charge image |

A colour composite is three filter exposures, so hits are drawn at three times the
single-band rate and each lands in one filter only.

## Morphology

Hits arrive as a Poisson process in 16×16 native-pixel cells (exponential waiting times,
so a longer shutter adds hits without moving the existing ones). Each has a random
direction and an incidence-dependent projected length (`span ∝ incidence⁴`): most are
spots or 2 to 3 pixel dashes; grazing particles leave longer tracks with a kink and
uneven ionisation along the path. Thick ground CCDs get longer, brighter worms. IR arrays
have broader charge diffusion and rare snowballs (Si:As: broader showers). Charge
per hit is about 550 to 1150 e⁻ plus 210 e⁻ per pixel of path (× 6 for thick
deep-depleted ground devices). When a display pixel bins many native pixels, or the
integration is very long, hits are approximated by their integrated charge.

## Stacks

Sub-exposures with N ≥ 3 are combined with a one-sided 5σ clip against the noiseless
model expectation (shot, read and quantisation noise), as CR-rejecting pipelines do
(e.g. `crrej`, `astrodrizzle` with a model median). Rejected samples are dropped from the
mean; if every sample is flagged, the least contaminated one is kept. Single exposures
and N = 2 keep their hits.

## Realism check

Reference: ACS Instrument Handbook, WFC cosmic rays: 1.5 to 3 percent of pixels are
affected in a 1000 s exposure (figure quoted from the handbook as recalled, not
re-fetched for this change).

Test: `photoreal/tests/observe.spec.ts`, "cosmic rays match the ACS/WFC hit fraction".
It renders the calibrated `hst_acs` tap at about one display pixel per native pixel
(15 µm pixels, 1000 s, one exposure), differences it against the same seeds without
hits, and counts pixels more than 5σ above the noise. Measured on this build: 1.5 %,
1.6 % and 2.1 % per filter. The test requires 1 to 3.5 %. With `stackCount` 4 the
residual is 0.02 to 0.06 %, more than 30 times lower.

## Not modelled

- Hot pixels, persistence after bright hits, and charge-transfer trails.
- South Atlantic Anomaly passages and solar particle events.
- The clip uses the model expectation rather than a sample median, so a
  badly mis-modelled scene would be clipped too.
