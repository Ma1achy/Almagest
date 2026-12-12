# Measuring the photoreal deep field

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
