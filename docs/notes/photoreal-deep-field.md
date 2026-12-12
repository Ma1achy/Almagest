# Measuring the photoreal deep field

## What disappeared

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

## Paired measurements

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

## Cinematic is a creative display choice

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
