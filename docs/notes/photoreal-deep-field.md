# Measuring the photoreal deep field

## Round four — sky colour and the bright population

### Why XDF has red noise

The round-three sheet combined F814W, F606W and F435W as RGB, with
identical nMgy scaling. Its central 900² model patch already had nearly
the correct **linear** standard deviations (36.64, 13.20, 21.21 versus
36.58, 13.00, 21.24 in 10⁻⁶ nMgy per 30 mas pixel). The discrepancy
was in the origin of signed flux. The survey was median subtracted
including galaxies. The simulated blank sky was close to zero, while
masked survey means were −2.88, −1.96, −1.19. The shared clip made
more of every positive noise excursion visible, especially F814W.
The original survey medians were +13.11, +1.15 and +0.63 before sky
subtraction. A larger sky background in the raw red image alone cannot
explain the display difference.

[Illingworth et al. 2013, tables 3 and 4](https://arxiv.org/pdf/1305.1931)
give the following checks in RGB order. Use a 0.35″ diameter aperture
(109 discrete pixels). Divide 10^(0.4 × (22.5 − m₅)) by five for its
1σ flux. The independent-pixel equivalent divides again by √109.

| ACS | ks | exposures in stack | 5σ AB | aperture σ | independent σ | detector estimate |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| F814W | 50.8 | 362 | 29.1 | 458 | 43.9 | 56.6 |
| F606W | 174.4 | 286 | 30.3 | 152 | 14.5 | 14.9 |
| F435W | 152.4 | 164 | 29.8 | 240 | 23.0 | 20.4 |

For a sensitivity check use σ = 0.6 × 10^(0.4 × (22.5 − ZP)) ×
√((sky + dark)/t + N × RN²/t²) nMgy. The 0.6 is the output/native
linear pixel ratio for a point drop. Effective throughput is already
in AB zeropoints 25.937, 26.489, 25.652. The mosaics are in e⁻/s,
so applying an additional DN gain or throughput would double count.
Use [ACS handbook table 9.1](https://hst-docs.stsci.edu/acsihb/chapter-9-exposure-time-calculations/9-2-determining-count-rates-from-sensitivities)
average skies of 0.1036, 0.1288, 0.0308 e⁻/s/native pixel as proxies,
assuming 0.006 dark and 4.5 e⁻ per read. These are illustrative,
especially for F814W where using all stack reads overstates local
coverage. Rates vary with epoch and pointing. XDF corrected post-SM4
CTE degradation. Residual read, transfer and resampling correlations
enter the measured spectrum and aperture variance. No single CTE gain
is identifiable from a coadd. The point kernel (pixfrac zero) explains
the relatively flat XDF spectrum. The measured aperture σ divided by
(√109 × pixel σ) is 1.24, 1.20, 1.14 in the survey crop,
including confusion. The shorter integration and lower sensitivity
than F606W both make F814W visibly noisier.

### Comparison pipeline

The scene shader returns linear light. The survey comparison adds
detector noise and sky subtraction outside the shader. Keep the camera
gain, linear sky and display weights unchanged. Use a source veto in
all available bands (σ=4 px blur, 3 robust σ cut, 21 px maximum filter).
Estimate the signed residual left by median subtraction including
unresolved wings. Fit the mean after winsorising the 10% tails within
each survey, then average surveys equally by filter and sampling family.
For the common NIRCam short-wave triplet, pool in units of local
linear noise because CEERS and JADES have different detection limits.
Restore the mean calibration depth for the JADES sheet. PRIMER and
COSMOS-Web have distinct filter sets and use their own fitted offsets.
Shift the masked simulation mean before stretching. This empirical
correction includes the effects of the catalogue cutoff and crowding.
It is specific to the comparison pipeline.

Use the science mosaics to preserve the negative tail and apply the
same release rendering to both halves. Smooth at σ=1 px, multiply each
channel by asinh(y / 0.000032) / (4.8 y) with y the channel mean
floored at 10⁻¹⁰ nMgy, clip to [0,1] and truncate to bytes. Publicity
JPEGs have no uniform calibrated inverse stretch. These measurements
describe the shared stretch, not the individual press teams' edits.
Black is Rec.709 weighted byte luminance, chroma is max minus min and
red fraction requires strictly greater R than both other channels.
For two-band CANDELS use equal-weight luminance, absolute difference
and R>G. Duplicate G into B only for viewing.

### Sampling and reproduction

Run from photoreal with OUT set to a fresh scratch folder, F to
segmented/fields and R to the output directory. The feedback folder
includes the MAST URL inventory, strip, WCS alignment and exposure
helpers. Run strips.py, align.py and exposures.py in OUT. Download
the three XDF 30 mas science FITS in sources.json as 814.fits,
606.fits and 435.fits there. Use NumPy, SciPy, Pillow and Astropy.

```sh
OUT="$OUT" node_modules/.bin/vite-node tools/field-render.ts
python3 tools/field-population.py "$F" "$OUT" "$R"
python3 "$R/summarize.py" "$R"
python3 tools/field-compare.py "$F" "$R" "$OUT" > "$R/statistics.txt"
```

Sample disjoint 192² tiles across the full HUDF/XDF footprint and
in central strips of CANDELS COSMOS, UDS, EGS, GOODS-N/S, GOODS v2
N/S and the Abell 2744 and MACS0416 Frontier Fields parallels. The
independent GOODS reductions overlap CANDELS on the sky. Use the
segmented JADES DR2, CEERS, PRIMER and COSMOS-Web products. For the
latter two, align long-wave images by WCS with bilinear interpolation
at 31.2 mas, which adds covariance. Only a narrow COSMOS-Web overlap
supports 160² tiles. Convert MJy/sr with pixel solid angle and
3.631 μJy per nMgy. Reject missing coverage, <40% blank sky or fewer
than three fully blank 32² subtiles. Split by alternating neighbours
in geometric mean linear noise. Odd and even tiles share survey
systematics. This is an internal validation, not a new sky survey.

For each field, fit eight radial bins of the normalised Hann-windowed
periodogram to Nyquist on the calibration half. Compensate for
the second application of the Hann window by measuring its response
on an independent Gaussian noise draw and iterating twice. Generate fresh Fourier
phases, resample fitted band depths and residual scatter, and add to
independent crops of the same rendered pointing. Compare with the
other half. This tests the noise transfer at matched depth. The
full-size XDF and JADES sheets retain their spatial depth estimates
from first differences and the detection-scale fit from round three.
The model never uses real sky pixels as texture.

### Population changes

Keep the five optical census bins. Join the bright extension
continuously at 23.5 AB and boost noncompact star-forming radii
by up to 0.12 dex, tapering to zero at 27 AB. Broaden continuum
slopes to −0.98…0.66, flatten beyond rest 0.8 μm and vary UV
attenuation including the 2175 Å bump. Vary [O III] strength and
Hα equivalent width separately from slope. These are phenomenological
template choices. The two catalogue pointings guided this change.

### Validation against held-out sky

The 600 tiles from 14 survey products include 160 across the full
10,500² XDF. Half serve as internal validation. The table compares
equal-weight field means ± field SD with simulated means. Linear
entries are σ, display entries are RMS about zero. Indices 0, 1 and 2 give
the R/G/B order for the individual measurements in the feedback CSV.
The ACS RGB sample comprises two GOODS reductions, two parallels
and XDF. The NIRCam summary mixes four filter triplets.

| Measurement | ACS survey | ACS model | NIRCam survey | NIRCam model |
| --- | ---: | ---: | ---: | ---: |
| Linear σ R | 44.65 ± 24.53 | 45.18 | 30.61 ± 10.16 | 29.29 |
| Linear σ G | 28.39 ± 13.33 | 28.51 | 40.48 ± 16.82 | 40.05 |
| Linear σ B | 34.24 ± 14.27 | 33.75 | 105.18 ± 93.70 | 83.90 |
| Display R | 19.15 ± 11.92 | 18.94 | 18.86 ± 8.46 | 16.95 |
| Display G | 12.74 ± 6.69 | 12.39 | 23.16 ± 11.04 | 20.94 |
| Display B | 16.20 ± 8.34 | 15.46 | 36.32 ± 25.34 | 34.89 |
| Median chroma | 15.55 ± 9.41 | 15.69 | 24.20 ± 15.53 | 23.29 |
| Median luminance | 4.41 ± 2.95 | 4.75 | 6.21 ± 4.07 | 5.89 |
| All black % | 21.1 ± 3.4 | 20.7 | 23.5 ± 6.9 | 24.8 |
| Red dominant % | 27.6 ± 5.7 | 28.1 | 21.6 ± 1.4 | 21.0 |
| G low/high power | 4.68 ± 2.54 | 4.70 | 167 ± 269 | 199 |

All listed simulation means lie within the respective real field
ranges. CANDELS two-band means are 32.0% black and 33.1% R>G versus
29.1% and 34.4% simulated. The single ACS EGS test strip has very
noisy outliers. NIRCam long-wave interpolation inflates low/high ratios.
The raw NIRCam R/G sky offsets and ACS p16 luminance and chroma miss
the field-mean range. Individual fields also have misses. In particular,
the small COSMOS-Web sample gives a poor estimate of its blue RMS.
The radial fit misses directional striping visible in PRIMER. Linear
noise scales as exposure to the −0.28…−0.52 power in the six measured
ACS field/band pairs and −0.44…−0.51 in JADES. The displayed exponents
are −0.34…−0.44 and −0.46…−0.52.

### Same-pointing checks

Values below are survey / round three / round four. Noise rows use
the same central 900² shown on each sheet. Linear ratios are σ ratios.
The real XDF centre has less red dominance than its wider sample
(30.3% versus 34.3% on held-out tiles). The new sheet retains some
excess red there. The sky remains slightly brighter than the central
reference in both sheets. JADES still lacks the large central spiral
and bright spheroid seen on the left. These are different realizations.

| Measurement | XDF | JADES |
| --- | --- | --- |
| Linear σ R/G | 2.81 / 2.78 / 2.78 | .88 / .88 / .89 |
| Linear σ B/G | 1.63 / 1.61 / 1.61 | .88 / .87 / .87 |
| Display RMS R | 9.89 / 12.65 / 10.34 | 5.35 / 7.68 / 5.26 |
| Display RMS G | 2.75 / 4.40 / 3.01 | 6.44 / 8.56 / 6.26 |
| Display RMS B | 6.03 / 6.96 / 5.95 | 5.74 / 7.46 / 5.51 |
| Median chroma | 5 / 8 / 5 | 3 / 8 / 4 |
| Median luminance | .86 / 2.57 / 1.08 | .58 / 2.50 / .72 |
| All black % | 29.6 / 15.5 / 26.7 | 36.6 / 14.9 / 32.4 |
| Red dominant % | 30.3 / 37.5 / 31.9 | 18.8 / 27.4 / 20.8 |
| Detections at 27.5–28.5 | 273 / 275 / 272 | 149 / 125 / 125 |
| Median faint radius ″ | .167 / .167 / .190 | .217 / .217 / .167 |
| Bright detections | 202 / 141 / 148 | 109 / 106 / 134 |
| Bright radius ≥0.3″ | 105 / 53 / 65 | 53 / 43 / 62 |
| Bright median q | .686 / .690 / .687 | .666 / .672 / .672 |
| Bright high n | 30 / 30 / 12 | 21 / 19 / 18 |
| B−G width p84−p16 | .917 / .596 / .739 | .464 / .570 / .603 |
| G−R width p84−p16 | .781 / .456 / .788 | .368 / .632 / .544 |
| Colour correlation | .601 / .395 / .516 | .245 / .640 / .355 |
| Close pairs % | 56 / 56 / 59 | 65 / 67 / 68 |

Catalogue rows use the full cutouts and the round-three extraction.
Bright means detection-band magnitude below 26.5. The larger optical
discs recover some of the missing extended objects but high-n optical
detections fall. IR colours remain too broad. Faint sizes and pair
fractions also move away from the reference. These measurements are
sensitive to crowding and the small number of luminous sources.

Data credit goes to NASA, ESA, CSA, STScI/MAST, G. Illingworth,
D. Magee and the XDF team, the GOODS, CANDELS and Hubble Frontier
Fields teams, and the JADES, CEERS, PRIMER and COSMOS-Web collaborations.
See the feedback directory for the exact release URLs and tile tables.

## Round three — joint optical and infrared selection

The same sky is visible through all filters. Draw the **union** of F606W
and F150W to 29.8 AB. For each band, convert the evolving Schechter mass
function below into a luminosity function at each redshift using the
attenuated template response and M/L. Retain the HDF-S optical calibration
through 28.5. Beyond that, extrapolate with slope 0.21 per mag. Multiply
optical counts in each 0.1 mag bin by the ratio of the infrared-only to
optical integrals to obtain the additional F150W counts. The boundary uses
bin midpoints with a second exclusion at the sampled magnitude, slightly
undercounting sources within 0.05 mag of the cut. Extend the grid to z=8.775.
This is a calibrated model with uncertain extrapolations at high z.

The star-forming continuum grid spans slopes −0.74 to 0.48 in fν versus
wavelength, with progressively more dust at higher stellar mass. Add [O II],
Hβ, both [O III] lines and Hα to the registered filter integrals. Rest Hα
equivalent width for the bluest template grows as 90 Å × (1+z)^1.55 up to
800 Å. Line ratios and scatter between templates are illustrative. Custom
monochromatic probes retain continuum only. At fixed mass, extend sizes
as 1/(1+z) above z=2.75. Offset irregular sizes by +0.065 dex and compact
starbursts (11.5% of star-formers) by −0.27 dex. Assign compact systems
n=3.8 and intrinsic thickness 0.54. Thin discs remain among massive
regulars. Irregulars have thickness 0.38 and put 16–42% of resolved light
in knots of unequal width. Raise the short-range projected density contrast
and reduce its correlation cell to 2.6″. Pair fractions include projection,
split knots and blends.

### Measurement

Repeat the commands below with r3 as output. Use the same WebGPU shader,
survey cutouts, detection, apertures and PSFs as round two. The CSV files
are matched extractions from the survey mosaics and simulation. They are
not official release catalogues. Measure apparent q from eigenvalues of
signed, sky-subtracted second moments weighted by a Gaussian of σ=0.24″
about each peak. Omit nonpositive minor moments from q and nonpositive blue
fluxes from colour-colour statistics. Use all detections to 28.5 for pairs
and m<26.5 for shape and two-colour comparisons. The two fields are small,
and the same fields guided parameter choices.

Following the [DrizzlePac description of covariance](https://hst-docs.stsci.edu/drizzpac/chapter-3-description-of-the-drizzle-algorithm/3-3-weight-maps-and-correlated-noise),
the ideal stacked preview redistributes signed detector samples by mean
square-drop overlap for uniform dithers and equal weights. The calibrated
tap stays on the native grid. Physical cameras already use native pixel
overlaps. For the comparison sheets, approximate the effective drizzle
kernels by Gaussian σ=0.28 px (XDF) and 0.52 px (JADES). Infer spatially
varying noise from first differences in 128 px squares and fit a separate
6 px background component to the 2 px detection RMS. This approximates
the final mosaic without access to exposure weight maps. Report mean
Hann-windowed periodograms over the quieter half of 32 px tiles in eight
equal frequency bins from 0 to 0.5 cycles/pixel. Tile selection on power
below 0.125 cycles/pixel biases the first two bins low. Noise amplitude
and correlation are calibrated on these images.

### Results

Each cell gives survey / model. Sizes are fitted circular half-light
radii in arcsec. Colours use F606W−F814W and F150W−F200W.

| AB | XDF N | Re | Colour | JADES N | Re | Colour |
|---|---:|---:|---:|---:|---:|---:|
| 21.5–23.5 | 5/1 | 0.19/0.15 | 1.56/0.53 | 12/5 | 0.32/0.11 | 0.28/0.52 |
| 23.5–24.5 | 17/18 | 0.28/0.26 | 0.33/0.20 | 10/14 | 0.44/0.32 | 0.11/-0.05 |
| 24.5–25.5 | 54/34 | 0.42/0.25 | 0.46/0.17 | 30/26 | 0.25/0.22 | 0.11/0.17 |
| 25.5–26.5 | 125/88 | 0.32/0.22 | 0.27/0.32 | 53/61 | 0.22/0.22 | 0.06/0.11 |
| 26.5–27.5 | 189/163 | 0.19/0.19 | 0.17/0.22 | 65/96 | 0.19/0.18 | 0.06/0.12 |
| 27.5–28.5 | 273/275 | 0.17/0.17 | 0.15/0.13 | 149/125 | 0.22/0.22 | 0.05/-0.07 |

Median colours are blue−green and green−red. The last column gives
the fraction with a neighbour at 0.6–1.5″.

| Catalogue | N | n = 0.65, 1, 1.8, 3.8 (bright) | q (16/50/84%) | Colours | Pearson r | Pair fraction |
|---|---:|---|---|---|---:|---:|
| xdf-survey | 664 | 26, 56, 90, 30 | 0.488/0.686/0.848 | 0.489, 0.335 | 0.601 | 0.563 |
| xdf-model | 579 | 14, 35, 62, 30 | 0.516/0.690/0.838 | 0.405, 0.295 | 0.395 | 0.556 |
| jades-survey | 323 | 15, 30, 43, 21 | 0.506/0.666/0.819 | 0.238, 0.107 | 0.245 | 0.650 |
| jades-model | 327 | 14, 28, 45, 19 | 0.490/0.672/0.800 | 0.154, 0.108 | 0.640 | 0.667 |

The measured short-range excess w(0.6–1.5″) is 0.802/0.558 in XDF and
0.280/0.499 in JADES. The neighbour fractions agree more closely than
the excess because the catalogue densities differ. Compared with round
two, the faint optical colour shifts from 0.32 to 0.13 and JADES recovers
125 rather than 36 faint detections. The high-n count matches XDF but
its fraction remains high (21% against 15%). Inspection at 30 mas/px
shows less uniform orange elongation and more irregular groups. Bright
extended objects remain scarce, especially in the XDF 24.5–26.5 bins.
The blue−green spread is too narrow in XDF and the two infrared colours
are too strongly correlated. The model includes neither survey-specific
diffraction spikes nor the large JADES background streaks.

Detection-band power in 10⁻¹⁰ nMgy², ordered from lowest frequency to
Nyquist, is tabulated below. The accompanying statistics.txt includes
each of the six bands, RMS, bin percentiles and correlation estimates.
All six smoothed RMS values agree to within 0.1%. The XDF low-frequency
residual is larger than the pixel-scale discrepancy.

| Band | Source | Power in successive 1/16 cycle/pixel bins |
|---|---|---|
| F606W | XDF | 1.289, 1.296, 1.519, 1.549, 1.516, 1.509, 1.505, 1.497 |
| F606W | Model | 1.521, 1.288, 1.537, 1.571, 1.560, 1.555, 1.545, 1.539 |
| F150W | JADES | 6.656, 4.691, 4.046, 3.303, 2.630, 2.040, 1.535, 1.185 |
| F150W | Model | 6.882, 4.417, 4.309, 3.580, 2.811, 2.112, 1.591, 1.256 |

## Round two — the population behind the counts

The measurements below supersede the Gaussian-shell results in the historical
section. The selection remains HDF-S F606W 23.5–28.5 with the same 1,313,400
sources/deg² and smooth count slope. A separate extrapolation from 21.5 to
23.5 adds about 1% by number. It affects the total flux appreciably.

### Model and assumptions

* Sample 0.1 mag strata. Within each, weight template and redshift by
  comoving volume times a single Schechter mass function per dex evaluated
  at the mass required by the observed magnitude. The mass-to-magnitude
  Jacobian is constant for each template. The evolving knees near log M=10.7,
  faint slopes and declining normalisations are **model choices** guided by
  [Tomczak et al. 2014](https://arxiv.org/abs/1309.5972), extrapolated outside
  their mass range and beyond z=3. The marginal counts are imposed, so this is
  not an independent prediction of N(m).
* The 12 spectra use broken power laws, a 4000 Å break, wavelength-dependent
  dust, approximate Lyα forest transmission and a Lyman limit. Integrate the
  redshifted spectra with the registered filter weights. Custom monochromatic
  probes sample directly. Adopt M/L in V of 3/(1+z) for passive galaxies and
  0.72/(1+z)^1.15 for star-formers. The continuum and dust weights were tuned
  using XDF. Flux in each band is F606W flux times its response ratio.
  With flat Ωm=0.3 and H0=70, DL=DA(1+z)² gives bolometric surface brightness
  scaling (1+z)^−4, with one bandwidth factor restored for fν
  ([Hogg 1999](https://arxiv.org/abs/astro-ph/9905116)). Applying dimming
  again in the shader would double count it.
* Draw semi-major half-light radii with the slopes, normalisations and
  log scatter in [van der Wel et al. 2014, Table 1](https://arxiv.org/pdf/1404.2844#page=14).
  Hold the last bin above z=3 and bound radii to 0.025–1.65″. Inclinations are
  isotropic with a type-dependent thickness. Approximate Sérsic curves with
  positive Gaussian mixtures, regularise subpixel axes, and truncate at
  max(4.5 Re, 2.3 pixels). Expect small integrated-flux errors from truncation
  and sampling. Spiral modulation averages to zero azimuthally. Knots share
  up to 35% of the light. The irregular probability increases with z.
* Three independent angular density fluctuations modulate all size classes.
  For a grid of side L, the covariance is proportional to the product over
  axes of max(0,1−|Δx|/L). The sum at L=3,9,27″ produces projected groups.
  Finite voxel occupancy suppresses very close pairs. This is a projected
  correlation model without common halo redshifts. A softened 0.5″ isothermal
  deflection with 2″ core assumes distant sources. An enabled explicit lens
  replaces it. The unlensed Galactic point population uses a nominal
  1,750/deg² with Planck colours and the camera's existing pupil PSF.
  Ideal optics do not add artificial spikes.

### Survey checks

From photoreal, run the following with Chrome WebGPU, NumPy, SciPy and Pillow.

```sh
R="$LAB/galaxy-splat-references/segmented/fields"
O="$LAB/galaxy-splat-scratch/feedback/deepfield/r2"
mkdir -p "$O"
npx vite-node tools/field-render.ts
python3 tools/field-compare.py "$R" "$O" > "$O/statistics.txt"
```

The WebGPU probe evaluates the galaxy shells alone at 0.03″/px. It uses one
sky seed in both filter sets. Compare the central 27″ crops with the
[HUDF XDF](https://archive.stsci.edu/prepds/xdf/) and
[JADES DR2](https://archive.stsci.edu/hlsp/jades) cutouts. The two survey
pointings differ. Photometry uses the full 76.8″ and 46.08″ squares.
Use ACS AB zero points 25.937, 26.489, 25.652 and convert JWST MJy/sr with
pixel solid angle. Approximate the PSFs by Gaussian σ=1.35 and 0.85 pixels.
Match the robust RMS after two-pixel Gaussian smoothing independently in
each band to within 0.1%. The noise correlation and PSF wings still differ.

Build catalogues from the images with identical 5σ local peak selection,
0.48″ radius apertures, local sky subtraction and positive red flux.
Fit circular PSF-convolved Sérsic growth curves in nine apertures to 0.54″.
These fits are coarse concentration estimates. Blends, split knots, stars
in the survey and the radius ceiling of 0.7″ can bias them. The curated
segmented class counts would be selection biased for this comparison.

Each pair below gives **survey / simulation**. Columns show detections,
median circular Re in arcseconds and median selection-band minus red AB
colour. XDF uses F606W−F814W and JADES uses F150W−F200W.

| Magnitude | XDF N | Re | Colour | JADES N | Re | Colour |
|---|---:|---:|---:|---:|---:|---:|
| 21.5–23.5 | 5/5 | .19/.42 | 1.56/.43 | 12/18 | .32/.28 | .28/.36 |
| 23.5–24.5 | 17/31 | .28/.32 | .33/.35 | 10/19 | .45/.32 | .11/.29 |
| 24.5–25.5 | 54/45 | .42/.25 | .46/.39 | 30/33 | .25/.25 | .11/.33 |
| 25.5–26.5 | 125/78 | .32/.25 | .27/.35 | 53/64 | .22/.19 | .06/.20 |
| 26.5–27.5 | 189/166 | .19/.18 | .17/.31 | 65/83 | .19/.19 | .06/.12 |
| 27.5–28.5 | 273/256 | .17/.17 | .15/.32 | 149/36 | .22/.18 | .05/.07 |

| Catalogue | n=0.65, 1, 1.8, 3.8 for m<26.5 | w(0.6–1.5, 1.5–3, 3–6, 6–12″) |
|---|---|---|
| XDF | 26, 56, 90, 30 | .802, .104, .003, −.033 |
| Model ACS | 13, 45, 88, 13 | .232, .217, .050, .035 |
| JADES | 15, 30, 43, 21 | .280, .002, .007, .026 |
| Model NIRCam | 22, 36, 68, 8 | .370, .147, −.044, −.041 |

The pair estimator is DD/RR−1 with analytic square-window edge correction.
Small-field variance is substantial. The simulation misses XDF's strongest
close-pair excess, underproduces high concentrations, and has a redder
faint optical median. Its F606W cut excludes many objects visible only in
the infrared. The JADES faint bin shows the consequence most clearly.
The CSV catalogues and percentile ranges accompany the sheets.

### Viewer regression

The original paired scene-peak procedure still runs before optics and
detector noise. It counts local maxima, including stars and knots. Blending
has the opposite effect at phone resolution. The number of galaxies drawn
per solid angle is independent of resolution.

| View | Expected galaxies, 23.5–28.5 | Peaks | Δ scene flux, nMgy |
|---|---:|---:|---:|
| Desktop launch | 585 | 698 | 16.78 |
| Desktop Cinematic | 1674 | 1675 | 57.08 |
| Chrome phone launch | 792 | 739 | 28.61 |
| Chrome phone Cinematic | 2264 | 1791 | 85.98 |

The 195 × 422 phone Cinematic tap recovers 79% of the expected count.
The phone check uses DPR 3 emulation. The desktop WebGPU regression also
checks for excess pairs at 0.6–1.5″ relative to 6–12″. Unit tests cover
the marginal counts, sizes, colours, dropouts, Sérsic mix and evolution.

## Historical measurements at ea5cf88

### What disappeared

The launch spiral and Ideal space camera have the same angular framing. At
4ade563 the farthest shell put one candidate per ~1,305″ cell (radius 158 in
voxel units). A unit-thick shell contributes about R² candidates per steradian.
Even taking the **maximum** web modulation, the five shells at density 0.35
give at most about 13,540 centres/sr near the default axis. Sum
R² × spawn × 0.35 × 1.65 over R = 158, 98, 54, 22, 11.5 and spawn = 0.52,
0.42, 0.30, 0.12, 0.065, allowing a factor 1.45² for the four finite shells'
off-centre observer. That gives under 0.0019 desktop and 0.0025 phone
centres per frame. Their relative surface-brightness profiles had no calibrated
apparent-magnitude distribution. There were zero measurable galaxies to
assign magnitudes to at this pointing.

For half-frame slopes x and y, the solid angle in sr is
4 atan(xy / √(1+x²+y²)). The desktop focal length was 3,089,737 px at
1440 × 900, the phone 1,338,886 px at 390 × 844 CSS pixels. DPR changes
sampling, with the same sky area. [Metcalfe et al., Table 10](https://arxiv.org/pdf/astro-ph/0010153#page=15)
give 1,313,400 galaxies/deg² summed over HDF-S F606W 23.5–28.5. The new
far shell samples a smooth fit dN/dm ∝ 10^(0.27m) over that interval.
The density control scales the **number** of sources, with 0.35 representing
this field. Counts below are expectations before obscuration and blending.

| View | Sky in arcsec | deg² | Expected to 24.5 / 25.5 / 26.5 / 27.5 / 28.5 |
| --- | --- | ---: | --- |
| Desktop ACS or Ideal | 96.13 × 60.08 | 0.000446 | 24 / 68 / 149 / 302 / 585 |
| Phone ACS or Ideal | 60.08 × 130.02 | 0.000603 | 32 / 91 / 202 / 408 / 792 |
| Desktop Cinematic | 162.58 × 101.61 | 0.001275 | 67 / 193 / 427 / 863 / 1674 |
| Phone Cinematic | 101.61 × 219.89 | 0.001724 | 91 / 261 / 578 / 1167 / 2264 |

The model approximates the published Vega bins as AB. Each draw integrates
to 10^(0.4(22.5−m)) nMgy in the reference band (0.398 to 0.00398 nMgy).
SED ratios give the other bands. The redshifts, elliptical Gaussian sizes,
colours and unclustered positions are illustrative. The fit describes one
pencil beam and magnitude range, with no completeness correction. The nearer
shells retain their older relative model. Coarse fly pixels transition to the
integrated count-law mean with a representative colour at 1.25–1.75″/px.

### Paired measurements

Toggle only enableDeepField with detectorFrame 12 for linear readbacks,
subtract off from on in F606W, and count strict eight-neighbour maxima above
0.00005 nMgy/px in the scene. The regression in photoreal/tests/observe.spec.ts
uses the same operation. Desktop taps are 720 × 450 and phone taps 195 × 422.
Chrome phone emulation used DPR 3, touch and forced fallback adapter reporting
(tier 2, 1,800 stars). The linear readback size is explicit and independent
of adaptive display resolution. Values below are summed differences in nMgy.
A detector-noise peak alone is a poor source identifier.

| Frame | Scene peaks | Scene | Optics | Calibrated |
| --- | ---: | ---: | ---: | ---: |
| Original desktop ACS | 0 | 0.07625 | 0.07624 | 0.07589 |
| Original desktop Ideal | 0 | 0.07625 | 0.07625 | 0.07625 |
| Original phone ACS | 0 | 0.10469 | 0.10477 | 0.10792 |
| Original phone Ideal | 0 | 0.10469 | 0.10469 | 0.10469 |
| Desktop ACS | 586 | 15.1641 | 15.1641 | 15.1636 |
| Desktop Ideal | 586 | 15.1641 | 15.1641 | 15.1642 |
| Phone ACS | 775 | 22.5168 | 22.5167 | 22.5193 |
| Phone Ideal | 775 | 22.5168 | 22.5168 | 22.5167 |
| Desktop Cinematic | 1645 | 51.1765 | 51.1765 | 51.1763 |
| Phone Cinematic | 2017 | 66.8239 | 66.8238 | 66.8237 |

At default framing the optics tap retained 586 and 775 peaks respectively.
5 × 5 pixel aperture photometry around the scene maxima gave cumulative
counts 15 / 56 / 128 / 303 / 552 and 35 / 89 / 203 / 448 / 745 at the
limits above. Those include aperture loss, blending and foreground dust.

Live Pages under /Rosse/ and local Vite initially agreed on the empty field
and diffuse floor. The corrected dev and Pages-base production builds agreed
on the default counts. Playwright WebKit on macOS recovered 0 then 586 desktop
scene peaks (15.162 nMgy after). This is a WebKit check, with no physical iOS
device tested. The sky pass samples world rays after stellar subdivision,
hierarchy culling and tile budgets. Its original deficit was already present
before optics, stochastic readout and display. Auto-exposure defaults off.

For a display check, freeze detector noise and difference paired screenshots.
In the outer 15% on each side of desktop and bottom 30% of phone, the 99.9th
percentile green-channel difference in 8-bit codes was 1 for ACS and 0 for
Ideal before. Desktop after gave 58 for ACS, 9 for Ideal and 148 for Cinematic.
Phone after gave 58 / 10 / 128 at tier 0 and 49 / 6 / 98 at tier 2
(173 × 375 backing grid). Forcing the adaptive scale to 0.512 on tier 2
(88 × 192) gave 32 / 1 / 66. At this sampling the smallest galaxies blend.
The default Ideal ACES look still hides many faint sources.

### Cinematic is a creative display choice

[Webb’s First Deep Field](https://science.nasa.gov/asset/webb/webbs-first-deep-field-nircam-compass-image/)
combines filter exposures spanning 12.5 hours to show a foreground cluster and
distant galaxies. The preset uses its own visible bands and ideal 4 m counter,
64 one-hour exposures and a centred, wider orbit. Independent ideal Poisson
counts add in one draw. Calibration divides by the total response. Integration
improves precision without multiplying calibrated flux.

The display follows [Lupton et al. (2004)](https://arxiv.org/abs/astro-ph/0312483)
by stretching a shared intensity and preserving colour ratios within gamut.
The creative choice is asinh(120Y)/asinh(120) on scene-referred HDR data,
with the existing chroma fit and sRGB encoding at reference white. It applies
equally to foreground and sky. It makes no claim to reproduce NASA's processing
recipe. The stronger stretch exposes truncated diffuse sheets, so this preview
retains their wings to ~3.7σ. Linear taps keep their original support policy.
