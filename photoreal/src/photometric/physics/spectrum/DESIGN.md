# One renderer, 100 Hz to 1e20 eV

Status: design plus CPU physics. Nothing here is wired to the march yet, and
no march cost below has been measured; costs are operation counts.

## 1. The setting

A view has three channels. Each channel is a passband: any centre and any
width (`topHat(centreUm, dLn)`) or any throughput curve, so gamma, optical and
21 cm can share a frame. Named instruments are presets that fill this in.
`channelTransport(passband)` does every spectral integral on the CPU and
returns a few numbers per channel; the shader never sees a wavelength. It also
returns `basis`: whether the band rests on measurement, theory or a trend
carried past its fit.

The default is an ideal telescope: no beam, no photon noise. Section 6 has the
optional instrument layer.

## 2. What emits and what absorbs

"Stored" means the scene already holds the quantity that sets the brightness.

| Regime | Emits | Absorbs or scatters | Stored | Missing |
|---|---|---|---|---|
| Above ~10 TeV | pion decay | pairs on the CMB (0.141/kpc at 2.2 PeV) and on the galaxy's own infrared light (tau 0.2-0.6 at 150 TeV) | gas | cosmic-ray density |
| Gamma, 0.1 GeV-10 TeV | pion decay, bremsstrahlung (both gas x cosmic rays), inverse Compton (radiation x electrons), pulsars | pairs on nuclei; clear below about 1e25 H/cm2 | gas, starlight and dust fields | cosmic rays, pulsars, nucleus |
| MeV | inverse Compton, bremsstrahlung, 511 keV, 26Al | Compton scattering, which moves photons more than it removes them | gas, young stars | electrons, positron map |
| Hard X-ray, 10-300 keV | X-ray binaries, nucleus | Compton; metals below 20 keV | stellar mass, star formation | point sources, nucleus |
| Soft X-ray, 0.1-10 keV | hot gas (mostly metal lines), binaries, supernova remnants, nucleus | photoelectric on H, He, metals in gas and grains; dust scatters into halos 360"/E(keV) wide | gas and dust | hot gas, sources, line table |
| Extreme UV, 13.6-100 eV | hot stars, hot gas | H and He photoionisation: 100-400 times the V extinction | gas | stellar spectra below 912 A |
| UV to infrared | as now | as now, unchanged | all | - |
| Submillimetre | dust | dust (kappa ~ lambda^-1.68) | dust | - |
| Microwave | free-free, spinning dust, synchrotron, dust tail | nearly none | n_e^2 (`neb`, H II shells), dust | cosmic-ray electrons, field |
| Radio | synchrotron, free-free | free-free; the plasma itself | n_e^2 | electrons, field |
| 21 cm, CO | HI at its spin temperature, CO | the same gas, in the same velocity channel | HI and H2 by phase, rotation curve | line-of-sight velocity in the march |

## 3. Where the view goes dark, and where it refuses

| End | What happens | Where |
|---|---|---|
| Below ~3 MHz | free-free absorption; the disc becomes an opaque wall at 8000 K | depth 1.0 at 1 MHz to the pole in this model; the measured all-sky mean is about 5 |
| Below ~100 kHz | Razin: plasma suppresses synchrotron | 20 n_e/B |
| Below ~1.5 kHz | under the plasma frequency; waves do not propagate | 8.98 kHz sqrt(n_e), n_e = 0.03 |
| Below 100 Hz | **refused**: a wave near the 14 Hz gyrofrequency is guided by the field and is not light | `SpectralDomainError` |
| 100 TeV-10 PeV | pairs on the CMB: 31 % of 2 PeV light survives from the centre to the Sun | `photonPairOpacity` |
| Above ~1e17 eV | no Galactic nucleus is energetic enough: nothing emits | `nucleonFlux` |
| Above 1e20 eV | **refused**: no parent particle measured | `SpectralDomainError` |

Above about 1e19 eV pairs on the extragalactic radio background matter too.
That background is uncertain by about ten times and is left out; the galaxy is
dark there anyway. The Earth's ionosphere (10 MHz) belongs to an observer
layer, not to space.

## 4. Extinction that varies by band

Now: one scalar per step (tau_V per length) times three `k_ext`. That holds
only while dust is the sole absorber and its composition is fixed. In general:

    d tau_c / ds = kappa_V * k_dust,c
                 + kappa_V / t(R) * (sigma_gas,c + f_H2 * dsigma_H2,c)
                 + j_rec * K_ff,c
                 + kappa_vac,c

- `t(R)` is tau_V per hydrogen, 4.83e-22 cm2 at solar metallicity, times the
  dust-to-gas ratio. It is a function of radius: **one row in the radial
  table, not a brick channel.**
- Metals follow dust with radius, so only H and He need `t(R)`.
- `f_H2` matters only from 15 eV to about 1 keV. The sampler adds the phases
  into one scalar; it must return two (total, H2) for those bands.
- `j_rec` is already sampled for H-alpha.
- `kappa_vac` is a constant along the ray.
- Pair production and Compton use `sigma_gas`; no new term.

Cost per step: one table read (radius is already in hand) and about 9
multiply-adds for the three channels. Cost per octree brick: none. Optical
views should compile or branch the last three terms out: their coefficients
are zero there, so the picture is identical by construction. Because the
filled coefficients are uniforms, this must be a pipeline constant or a
uniform branch, not a per-step test on data.

Four things in the march assume dust in V and need care:

1. Step crossings and skip thresholds are in tau_V. Scale them by the largest
   total extinction of the three channels over V, or a 200 A view (435 times V)
   will step straight through its surface.
2. Early termination uses the most transparent channel. A gamma + optical +
   21 cm frame therefore never stops early: it costs what a clear view costs.
   The transparent channels need only column integrals, so the later fix is to
   finish them from a coarser level once the opaque channel is done.
3. The light bricks hold tau_V toward the light groups. Scattering is
   negligible outside 0.01-10 um except X-ray halos, so other bands skip them.
4. A wide band over an edge is not one colour: `spread` exceeds 2. Split it
   into sub-bands on the CPU and average the results, as separate draws or
   accumulated frames.

## 5. New emitters

All share the march; each is a coefficient per channel times a density.

| Emitter | Emission per length | New storage |
|---|---|---|
| Free-free | j_rec x coefficient | none |
| Submillimetre and spinning dust | kappa_V x coefficient | none |
| Pion decay, bremsstrahlung | n_H x cosmic-ray(R, z) x coefficient | two radial rows, one height |
| Synchrotron | electrons(R, z) x B^p; p from the CPU spectrum | field: three radial rows and a height |
| Inverse Compton | electrons(R, z) x (CMB + light field) | reuses the light froxels |
| Hot gas | n_e^2 x Lambda(band, T) | an analytic halo; bubbles where young clusters are |
| 21 cm, CO | n x profile(v - v_los) with opacity | none; v_los from the rotation curve |
| Binaries, pulsars, remnants, nucleus | points and small shells | the point-source pass and existing primitives |

Cosmic rays, the field and the hot halo are smooth over kiloparsecs, so they
are functions of radius and height, not brick channels. Synchrotron filaments
and compressed fields in arms would need a field that follows the gas (B ~
n^0.5 above about 300 cm^-3); that is a later step and still analytic.

An emitter whose three coefficients are all zero is not evaluated.

## 6. Ideal and real telescopes

An ideal view is sharp at the pixel. The aperture it implies at 1 arcsec,
D = 1.22 lambda / theta (`apertureFor`):

| Band | 1 MeV | 2 keV | V | 100 um | 850 um | CO | 21 cm | 100 MHz | 1 MHz |
|---|---|---|---|---|---|---|---|---|---|
| Aperture | 0.3 um | 0.16 mm | 14 cm | 25 m | 214 m | 654 m | 53 km | 754 km | 75,000 km |

Show that number beside the view. If the user picks an aperture, the
existing point-spread code applies the limit. Two natural blurs are not the
telescope's: low-frequency radio is scattered by interstellar plasma (grows as
lambda^2.2; not modelled), and X-ray dust halos are part of the scene.

Real instruments are optional presets on the same layer: a beam (Fermi-LAT
0.8 deg at 1 GeV, 3.5 deg at 100 MeV; eROSITA 26"; Chandra 0.5"; a VLA-like
array 1.4-46" at 21 cm), then photon counts. Noise is Poisson on counts for
gamma and X-ray and radiometer noise (T_sys / sqrt(bandwidth x time)) for
radio. Beam figures are from memory: check each when its preset is written.

Counts for this galaxy at 1 Mpc, spread evenly over a 15 kpc disc, one e-fold
of bandwidth, 1 m2 of perfect collector (sum of section 8's flat model):

| Band | Photons / m2 / s | Time for 100 photons per arcsec2 |
|---|---|---|
| V | 8.9e8 | 3 s |
| 1 keV | 68 | 1.4 years |
| 5 keV | 17 | 5.7 years |
| 100 keV | 0.05 | 1,900 years |
| 1 MeV | 5.6e-3 | 17,000 years |
| 1 GeV | 2.9e-5 | 3 million years |
| 1 TeV | 3.3e-10 | 3e11 years |

So real gamma images of a galaxy are a few photons per beam, and X-ray images
are point sources over a sparse haze; the ideal view must be the default. In
radio the galaxy is 39 Jy at 21 cm and noise per beam is
2 k T_sys / (A sqrt(2 B t)): for 25 K, 1e4 m2, 100 MHz and an hour, 8 uJy.

## 7. What is checked against the sky and what is theory

| Band | Standing |
|---|---|
| UV to 1 mm | measured; the renderer's own calibrated tables, untouched |
| 1 mm-1 cm | dust slope measured to 10 %; spinning dust amplitude measured, spectral width assumed |
| 408 MHz | local emission gives 12.7 K at the pole; the measured Galactic part is about 9-14 K |
| 21 cm, CO | atomic constants exact; excitation temperatures are the scene's |
| 1-30 MHz | theory; turnover at 2 MHz against 3-5 MHz measured over the whole sky |
| Below 1 MHz | theory only |
| 13.6-100 eV | absorption measured in the laboratory; almost no sky data, since the ISM is opaque |
| 0.1-10 keV | absorption from published fits; hot-gas brightness is an input; X-ray sky maps not compared |
| 10 keV-30 MeV | theory, with the binaries' totals as input |
| 50 MeV-50 GeV | compared with Fermi-LAT's emissivity per atom: 80 % too bright at 93 MeV, 20 % at 0.5 GeV, within 10 % near 0.9 GeV, 25-35 % too faint at 2-40 GeV |
| 1 TeV-1 PeV | theory. LHAASO sees about 3 times the usual hadronic prediction toward the inner galaxy; not reproduced |
| Above 1 PeV | theory; opacity agrees with the published calculation |

## 8. A whole galaxy against published totals

`node tools/spectrum/run.mjs tools/spectrum/milky-way.ts <out>` uses the
scene's gas and stars. The cosmic-ray density outside the Sun's radius is not
known well, so there are two runs: flat to 20 kpc, and falling by e in 3 kpc.

| Band | Published, erg/s | Flat | Falling |
|---|---|---|---|
| Starlight 0.1-8 um | 1.96e44 | 0.78 x | 0.78 x |
| Infrared | 5.2e43 | 0.85 x | 0.85 x |
| Synchrotron | 2.76e38 (1.48-3.72) | 1.86 x | 0.97 x |
| Pion decay 0.1-100 GeV | 6.46e38 (4.79-6.75) | 2.11 x | 1.06 x |
| Inverse Compton 0.1-100 GeV | 1.76e38 (1.25-2.59) | 2.19 x | 1.55 x |
| Inverse Compton 0.01-100 MeV | 2.81e38 (1.09-5.63) | 3.14 x | 1.96 x |
| Bremsstrahlung 0.1-100 GeV | 0.88e38 (0.46-1.08) | 6.5 x | 3.2 x |
| All gamma 0.1-100 GeV | 9.12e38 (6.7-10.3) | 2.5 x | 1.4 x |
| Binaries 2-10 keV | 2.7e39 | 0.96 x (an input) | |
| Hot gas 0.5-2 keV | 0.8-5e39 | 0.003 x | |

Disagreements that stand:

- **Bremsstrahlung is about 3 times too bright** even with the falling disc,
  and too bright locally. Its cross-section conserves energy to 1 %, so the
  low-energy electron spectrum (or its use across the whole galaxy) is
  suspect. The published totals use older spectra than the Voyager 1 fit here.
- **Hot gas is 400 times too faint.** Two causes: no metal lines (58 times,
  a missing data table) and no bulge or dense centre.
- **The falling disc is not a fit.** It was tried as a bracket and happens to
  match; choosing it for that reason would be tuning.
- Ionising photons: 1.5e53/s in the scene against 3.2e53 published, so
  free-free is low by about 2.
- The scene's column to the exact centre is 7e23 H/cm2, nearly all in its
  central molecular peak; sight lines ending 300 pc short have 3.6e22.
  Published columns to central X-ray sources are 0.6-1e23.

## 9. Stages, cheapest first

March cost is an estimate of added operations per dense step, for a view that
uses the feature. For scale, a dense step now reads the gas maps for each
component, a radial height row, the halo brick, the dust-detail texture and
light; no percentage is given because none has been timed. A view that does not use it pays nothing, provided section 4's
branch is a pipeline constant.

| | Stage | Gives | Added march cost |
|---|---|---|---|
| 1 | Fill `k_ext` from `channelTransport`, and dust and free-free emission from a band average that is still to be written (`channelTransport` returns extinction only); any centre and width | 912 A to centimetre waves, continuous; free-free and dust sky | none: coefficients only |
| 2 | Extinction terms: gas, free-free, vacuum; rescaled thresholds | soft X-ray and extreme UV shadows, MHz wall, PeV horizon | 1 radial table read (2 loads and a mix), ~9 multiply-adds |
| 3 | Cosmic-ray and field rows; synchrotron, pion, bremsstrahlung, inverse Compton | radio continuum and gamma sky | 1-2 radial table reads, ~20 operations. The halo makes rays 4 kpc taller, but smooth: a separate coarse analytic segment |
| 4 | Binaries, pulsars, nucleus as points; remnants as shells | hard X-ray, most of the X-ray picture | none in the march; tens to hundreds of points |
| 5 | Hot halo and superbubbles with a line table | soft X-ray diffuse sky | 1 analytic density, ~10 operations |
| 6 | 21 cm and CO with velocity channels | line maps, self-absorption, rotation | v_los (1 table read) and one exponential per gas phase per channel: 9-12 exponentials for 3 velocity channels. A moment map is many frames |
| 7 | X-ray dust halos, Compton blur, beams, counts | instrument layer | screen space; none in the march |

Stage 2 before 3: without it the X-ray and low-frequency views are bright
where they must be dark. In clear bands (radio, gamma) rays never end early,
so those views cost what the galaxy costs with no opaque dust; that, not the
arithmetic, is the likely budget risk and should be measured first.

## 10. Data worth downloading (nothing has been)

| File | Source | Size | Buys |
|---|---|---|---|
| `kext_albedo_WD_MW_3.1_60_D03.all`, `_4.0A_40_`, `_5.5A_30_` | B. Draine, Princeton | not checked | one grain model through X-ray and to 1 cm; replaces the joins at 912 A and 1 mm |
| CHIANTI or AtomDB (APEC) line emissivities | chiantidatabase.org, atomdb.org | not checked; probably the largest | hot-gas lines: the biggest error here |
| `gauntff.dat` | van Hoof et al. 2014, Cloudy site | not checked | Gaunt factor to better than 0.1 % instead of 2 % |
| Verner & Yakovlev 1995 `table1.dat`; Verner 1996 `photo.dat` | University of Kentucky | 129 kB; 18 kB | metal edges by element, so abundances can vary |
| Stellar spectra below 912 A (e.g. a hot-star atmosphere grid) | to be chosen | not checked | extreme-UV stars, now zero |
| Fermi-LAT diffuse map, eROSITA all-sky maps, Haslam 408 MHz | NASA FSSC, MPE, NASA LAMBDA | not checked | sky comparisons for gamma, X-ray and radio |

Known gaps not on that list: spectra of remnants, pulsars and the nucleus;
511 keV and 26Al are not in the total spectrum; pair opacity on the galaxy's
own infrared light and on the extragalactic background is not in
`channelTransport`; nor is the plasma cutoff.
