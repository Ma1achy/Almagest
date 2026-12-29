# One renderer, 100 Hz to 1e20 eV

Status: stage 1 is in the renderer; the rest is CPU physics and design. No
march cost below has been measured; costs are operation counts.

Built in stage 1:

- `session.observeBands([{um, width}, ...])`: any centre and width per channel,
  100 Hz to 1e20 eV, in any mix. The Observe graph has a centre and a width for
  each channel. Registered bands still use their own filter curves and tables.
- Emission: the galaxy's one emission table, averaged over the filter
  (`anyBandTables`). Past 1 mm it continues as Rayleigh-Jeans starlight,
  free-free at 8000 K, and thermal plus spinning dust. Below 912 A it is empty.
- Extinction: dust, plus gas at the solar gas-to-dust ratio, as one number per
  channel. Free-free absorption is stage 2.
- `channelNotes` says on screen which emission and absorption a channel lacks,
  and when a band spans extinctions that differ by more than 2 times, how many
  parts to split it in. It warns; it does not split by itself.
- The march's first surface crossing scales with the most opaque channel's
  extinction over V beyond what dust can reach (`dv_band_depth`). It is 1 for
  every dust band, so those views do not change. The step rule can read the
  same function.
- An ideal view of custom wavelengths has no beam and no photon noise, and
  exposes each channel by itself. Channels whose light differs by 1e10 could
  not share a frame otherwise, so colour compares shapes, not power.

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
| Soft X-ray, 0.1-10 keV | hot gas (mostly metal lines), binaries, supernova remnants, nucleus | photoelectric on H, He, metals in gas and grains; dust scatters into halos 360"/E(keV) wide | gas and dust | hot gas, sources |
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
3. Scattering is negligible outside 0.01-10 um except X-ray halos; other bands
   need only the heating part of the starlight tables (section 13).
4. A wide band over an edge is not one colour: `spread` exceeds 2. Split it
   into sub-bands on the CPU and average the results, as separate draws or
   accumulated frames.

**A band with an edge inside it.** The 0.15 um default filter has 0.4 % of its
weight past hydrogen's 912 A edge. The mean opacity over the filter came out 17
times too high and made the channel nearly empty. Gas opacity is now matched to
the band's own transmission through 1e21 H per cm^2 (`band.ts`): exact at that
column, a little low for thinner gas and high for thicker when a band holds an edge.

## 5. New emitters

All share the march; each is a coefficient per channel times a density.

| Emitter | Emission per length | New storage |
|---|---|---|
| Free-free | j_rec x coefficient | none |
| Submillimetre and spinning dust | kappa_V x coefficient | none |
| Pion decay, bremsstrahlung | n_H x cosmic-ray(R, z) x coefficient | two radial rows, one height |
| Synchrotron | electrons(R, z) x B^p; p from the CPU spectrum | field: three radial rows and a height |
| Inverse Compton | electrons(R, z) x (CMB + light field) | reuses the starlight table |
| Hot gas | n_e n_H x Lambda(band, T) from `ElementEmissivity` | an analytic halo; bubbles where young clusters are |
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
array 1.3-46" at 1.5 GHz), then photon counts. Noise is Poisson on counts for
gamma and X-ray and radiometer noise (T_sys / sqrt(bandwidth x time)) for
radio. Checked against the observatories' pages: LAT below 3.5 deg at
100 MeV and 0.15 deg above 10 GeV, Chandra 0.5", VLA 1.3-46". Not found in a
readable source, so still from memory: LAT at 1 GeV and eROSITA.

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
| 408 MHz | local emission gives 12.7 K at the pole. The map has 18.6 K (north) and 20.9 K (south) within 10 deg of the poles; less 2.7 K CMB and 3-6 K extragalactic, 10-15 K. The extragalactic part is recalled, and one published fit is twice as large |
| 21 cm, CO | atomic constants exact; excitation temperatures are the scene's |
| 1-30 MHz | theory; turnover at 2 MHz against 3-5 MHz measured over the whole sky |
| Below 1 MHz | theory only |
| 13.6-100 eV | absorption measured in the laboratory; almost no sky data, since the ISM is opaque |
| 0.1-10 keV | absorption from published fits, 13 % above Wilms et al. 2000 at 1 keV; hot-gas lines from AtomDB; X-ray sky maps not compared |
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
| Hot gas 0.5-2 keV | 2.5e39 (0.8-5) | 0.16 x | 0.16 x |

Faults the radio view shows in the scene itself:

- **The diffuse ionised layer was an extrusion of the star-forming map; fixed.**
  Its light at height z was the young-star column straight below, so a peak
  0.1 kpc wide in the plane became a pillar 1 kpc tall. From the Sun that gave
  the streak over the centre (the central molecular zone) and the one at
  l = -12 deg (star-forming gas near the far end of the bar). Integrating the
  source map by hand gave both, so storage was not the cause. The layer's
  source is now spread by the flux of ionising light through a plane at the
  layer's own height, z / (2 pi (d^2 + z^2)^1.5) with z = 1 kpc
  (`gas-maps.ts` `digKernel`); every photon stays in the disc. It is not
  fitted. It changes H-alpha in the existing presets a little.
- **The 21 cm line is now drawn**, from the neutral gas of the same maps: each
  atom gives 3/4 h nu A, over the filter's width. It is optically thin:
  self-absorption by cold gas is not modelled, and the note says so. Gas is
  recovered from the dust maps by the disc's own dust-to-gas ratio at each
  radius (`hydrogenPerDust`); the total matches the disc's hydrogen to 2 %.
- **Clear bands were sampled by whole tree nodes; fixed for custom wavelengths.**
  The march reads a span as one column when the drawn bands barely see its
  dust. That is right for absorption, but in the radio nearly every span
  passes, and such a column holds no ionised-gas or line light. A view with a
  custom wavelength past about 2.5 um is now never judged clearer than V
  (`dv_step_k`). Named infrared
  presets keep the old rule and so keep their pictures and their cost.
- **Horizontal stripes in dust light; fixed.** They repeated every cell of the
  48-cell view grid that held the light. That grid is gone: the light now sits
  on a table around the galaxy (section 13). The dark lines above and below the
  plane from inside went with it.
- **Far ultraviolet scattered light; improved.** It was nearly absent
  because eight shadowed lights stood for all stars; section 13 replaces them,
  and it now fills the sky from inside. Not compared with GALEX.
- **Infrared lines of ionised gas; restored.** From 2.25 to 220 um the nebular
  light is the stellar table's own (about 5 times the H alpha power at 1 Myr).
  Past its last line free-free takes over again. That table has one line shape
  for all metallicities, so metal-poor gas gets solar line ratios there: open.
- **Young stars follow the star formation rate; fixed.** The scene budgeted the
  right r light for the last 126 Myr but drew most of it as old disc stars, so
  the far ultraviolet was 2.6 of the 6.7 (1e9 L_sun, 0.1-0.2 um) that Kennicutt
  & Evans (2012) give for 1.65 M_sun/yr. The rate is H2 mass over depletion
  time, as for H alpha. Stars under 5 Myr light H II regions, those to 30 Myr
  associations, those to 126 Myr the thin disc (the two ages are assumed). It is
  now 7.6: association sites hold some stars also counted in H II regions.

- **Redshift stops at the galaxy; fixed.** It applies to a galaxy seen from its
  cosmological distance. An eye in the disc, or within 1 % of that distance,
  sees z = 0 (`seenObs`), and setting the redshift no longer moves it.

Disagreements that stand:

- **Bremsstrahlung is about 3 times too bright: the electrons between 0.1 and
  3 GeV are the cause.** Divided by pion decay, which cancels gas mass and
  cosmic-ray map, it is 0.42 here against 0.136 published. The formula was
  checked against the paper and the cross-section conserves energy to 1 %.
  Replacing only the electrons by those Casandjian (2015) fitted to Fermi's
  local gamma rays gives 0.147; injecting Strong et al.'s own electrons into a
  one-zone galaxy gives 0.20-0.30 of our level (primaries only; theirs is 0.22).
  Our spectrum (Bisschoff et al. 2019) is 10 times theirs at 0.1 GeV, 2.7 at
  1 GeV and equal at 35 GeV. No detector sees that gap directly: Voyager stops
  near 80 MeV, and at Earth the Sun holds these particles back. The evidence
  conflicts. At 93 MeV pion decay plus bremsstrahlung is 1.48e-24 MeV/s/sr per
  atom with ours and 0.72 with Casandjian's, against 0.82 measured, though that
  paper calls its low-energy electrons poorly constrained. But with them
  the 408 MHz sky at the pole is 6 K, not 10-15 K, for this field and halo.
  Nothing was changed. The choice belongs to stage 3, with the field.
- **Hot gas is 6 times too faint over the galaxy; its lines are no longer
  missing.** At the local halo's 2.2e6 K the table gives 1.08 times the
  emissivity implied by Henley & Shelton's brightness and emission measure,
  with the scene's abundances and nothing adjusted (0.78 with Asplund 2021
  solar). Like for like it is 1.28: they fitted the emission measure with a
  Raymond & Smith plasma at Anders & Grevesse abundances. So agreement is good
  to about 30 %, and it checks our table and units, not the sky. Iron is 17 %
  of this light, and CHIANTI's iron is 7 times fainter at this temperature. What remains is geometry: only the local layer is counted, with
  no bulge and no bubbles.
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
| 1 | Fill `k_ext` from `channelTransport`, and dust and free-free emission from the band average; any centre and width | 912 A to centimetre waves, continuous; free-free and dust sky | none: coefficients only |
| 2 | Extinction terms: gas, free-free, vacuum; rescaled thresholds | soft X-ray and extreme UV shadows, MHz wall, PeV horizon | 1 radial table read (2 loads and a mix), ~9 multiply-adds |
| 3 | Cosmic-ray and field rows; synchrotron, pion, bremsstrahlung, inverse Compton | radio continuum and gamma sky | 1-2 radial table reads, ~20 operations. The halo makes rays 4 kpc taller, but smooth: a separate coarse analytic segment |
| 4 | Binaries, pulsars, nucleus as points; remnants as shells | hard X-ray, most of the X-ray picture | none in the march; tens to hundreds of points |
| 5 | Hot halo and superbubbles with a line table | soft X-ray diffuse sky | 1 analytic density, ~10 operations |
| 6 | 21 cm and CO with velocity channels (the optically thin 21 cm line is done) | line maps, self-absorption, rotation | v_los (1 table read) and one exponential per gas phase per channel: 9-12 exponentials for 3 velocity channels. A moment map is many frames |
| 7 | X-ray dust halos, Compton blur, beams, counts | instrument layer | screen space; none in the march |

Stage 2 before 3: without it the X-ray and low-frequency views are bright
where they must be dark. In clear bands (radio, gamma) rays never end early,
so those views cost what the galaxy costs with no opaque dust; that, not the
arithmetic, is the likely budget risk and should be measured first.

## 10. The element table

`data/element-emissivity.u16`, 2.9 MB (2.1 MB compressed): 30 elements, H to
Zn, by 51 temperatures (1e4-1e9 K, 0.1 dex) by 945 photon energies (1 mm to
200 keV, 2 % wide), lines plus continuum, per n_e n_H at abundance 1.
`elementWeights` takes the scene's ten elements and keeps the others at their
solar ratio to iron. `ElementEmissivity.channel(passband)` returns 51 numbers.

- Source: AtomDB 3.1.3; cobalt and zinc lines from CHIANTI 11.0.2, because
  AtomDB lists almost none; free-free below
  1.5 eV from van Hoof et al. 2014. At the 1.5 eV join AtomDB is 1.00 times
  free-free for hydrogen at 1e8 K, 1.06 at 1e6 K and 1.46 at 1e5 K, where the
  recombination light left out below the join matters.
- Li, Be, B and Cu have continuum and unresolved lines only; F, Sc and V have
  far fewer lines than their neighbours. Left out:
  gallium and beyond (NIST lists their wavelengths, but no source here has
  collision rates), and molecules.
- CHIANTI over AtomDB, lines, solar mix: 0.86-0.96 at 0.5-2 keV between 3e5
  and 1e8 K; 0.91-0.92 at 2-10 keV above 4e6 K; 0.64-1.5 at 0.1-0.5 keV above 3e5 K; up to
  2.0 at 13.6-100 eV near 2e6 K. That is iron's ionisation balance: at 6e6 K
  the main Fe XVII lines agree within 4 %, but at 2.5e6 K CHIANTI has half as
  much Fe XVII light and 4-8 times as much Fe XIV and Fe XV. For C N O Ne Mg Si S Fe, in bands where each shines, the
  middle 80 % of ratios are 0.81-1.19. Rarer elements scatter far more:
  CHIANTI lacks many of their ions. CHIANTI was solved here at low density
  without proton excitation, so part of the spread is that solver.
- Against NIST, 94-100 % of the strong-line light of He, C, N, O, Ne, Na, Al,
  Si, S and Fe has a line of the same ion within 0.3 %. Ca, Cl and V: 33-39 %.
- Assumes ionisation equilibrium and thin gas. Filters narrower than 2 % see
  bin averages. Gas lit by stars stays with the nebular tables.
- March cost: none if the hot gas has one temperature (three uniforms).
  Otherwise one filtered read of a 51-texel table per dense step. Not wired.

## 11. Checks against downloaded tables

| Value | Result |
|---|---|
| H, He, He+ photoionisation | equal to Verner et al. 1996 `photo.dat` at six energies |
| CO(1-0), (2-1) transition rates | equal to LAMDA |
| Emission measure to the pole | 1.406 (Hill et al. 2008) |
| Gaunt factors | 1.3 % mean difference from the full table; worst where kT is relativistic and h nu = 100 kT |
| Dust, 0.1 um to 9 mm | within 3 % of Draine's D03 file |
| Dust, 0.012-0.05 um | 1.4-1.6 times D03; gas dominates there |
| Dust, 1-10 keV | 0.88 times D03 |

Replacing the dust joins below 912 A by the D03 file is a small open task.
Still to choose: stellar spectra below 912 A, and sky maps for gamma and X-ray.

Known gaps: spectra of remnants, pulsars and the nucleus;
511 keV and 26Al are not in the total spectrum; pair opacity on the galaxy's
own infrared light and on the extragalactic background is not in
`channelTransport`; nor is the plasma cutoff.

## 12. Colour and composites (proposed, not built)

**One model.** A composite is a list of layers plus one final curve.
`SURVEY_PRESETS` becomes the saved list of composites; `press.ts` releases,
`channelMix`, `displayWeightsRgb`, `displayGain`, `luptonQ` and `stretch`
become fields of it. Nothing runs beside it.

| Layer field | Values |
|---|---|
| band | a registered filter, or centre and width; optional "lines only" (today's `nebularDeltaOnly` and the H-alpha weight) |
| colour | hue and saturation, a colour map (inferno and turbo exist in `display.wgsl`), or R, G, B weights |
| black, white | automatic from that band's own meter, or fixed in surface brightness |
| gain, strength | numbers; strength 0 hides the layer |
| stretch | linear, asinh (Q), log, power |
| combine | add, screen, brightness only |

Final curve: Lupton asinh on brightness, the Legacy `sdss_rgb` curve, a press
fit, or none.

**Order.** March -> one linear image per band -> telescope and detector per
band -> layer levels -> layer stretch -> colour -> combine -> final curve ->
gamut fit. Nothing after the detector is read by the physics. In a Lupton
composite the layers stay linear, are added, and only the final curve bends
them, so a colour ratio keeps its hue. Screen needs layers between 0 and 1, so
it follows the layer stretch. "Brightness only" replaces the brightness of the
layers below and keeps their colour (Euclid's VIS layer, the F1000W layer of
Lee et al. 2023).

**No new march for a colour edit.** `transportKey` holds the sorted list of
distinct bands and nothing else from the composite. Weights leave the band
table. Colour, levels, stretch, strength, order and combine are uniforms read
each frame. Changing a band, or adding one that is not yet marched, marches.

**More than three bands.** One march carries the light of every layer. The
march lane is building this for the `channelMix` presets, which today walk the
galaxy once more for each filter layer (GALEX and MIRI twice). Composites use
that march and add none of their own. What they need from it:

1. **At most six filters, each with its own opacity.** That is the largest
   default recipe as layers: `roman_wfi` and `jwst_nircam_sw_lw` use six
   distinct filters; `phangs_jwst` five; `phangs_hst`, `phangs_miri`,
   `wise_press` and H-alpha as its own layer four; `jwst_miri` three; `galex`
   two; every new default three, or one with a colour map.
   **At most eight lights over three opacities** for the presets kept exactly
   as today, where a filter that feeds two channels is dimmed by each
   channel's averaged opacity: `phangs_jwst` and `phangs_miri` eight,
   `roman_wfi` and `jwst_nircam_sw_lw` six, `jwst_miri` and `wise_press` five,
   `galex` and `phangs_hst` four.
2. Positions, dust density, steps and the light grid's geometry are shared.
   Per layer: extinction, scattered light, transmission and the added light.
   The ray ends when the most transparent layer is dark, so a clear band
   (radio, far infrared) beside an optical one sets the length for all.
3. A layer at strength 0 stays carried until removed, so turning it back up
   is immediate. Adding a band marches once again; it does not add a march. Past
   the most layers the march can hold, the interface says so and refuses.
4. The march writes four storage textures today, the portable limit, so more
   layers need a texture array or a buffer. That choice is the march lane's.

The cost of the shared march is not known until timed. For scale, what a
separate march would cost, which this avoids. Times are quoted from
`bakeoff/kernel-split/REPORT.md` (march only, mean of ten scenes, M3), not
measured with composites; the deposit and telescope passes come on top.

| | March | Range |
|---|---|---|
| Native 3024x1890, every ray | 382 ms | 111-764 ms |
| 1280x860, every ray | 74 ms | 31-149 ms |
| Native, one ray in 64 | 7.1 ms | 5.4-10.1 ms |

Memory at native size, calculated: 69 MB for the kept half-size march (three
`rgba32float` images) and 46-91 MB for the full-size band image (`rgba16float`
or `rgba32float`), for each three layers. Band tables are kilobytes.

**Exposure.** Each band has its own meter, black and white, in its own surface
brightness. Values are divided by the band's reference before they are stored
in half floats, so gamma rays and radio can share one picture. A lock joins the
exposure of chosen layers, for composites whose colour ratios carry meaning
(all Lupton ones). The ideal view's present `channelExposure` is this with
three layers.

**Editing.** A Layers list in the Display stage of the observe graph: add,
remove, reorder, edit, reset one layer or all. `obs.composite` is absent until
something is edited; reset removes it. It goes in the link, the PNG metadata
and undo history with the other observation fields. "Save" stores a named list
in the browser; export and import are the same JSON.

**Existing pictures.** Checked preset by preset against today's build, twice
each to know the noise:

- Three-band presets, film, true colour and the ideal optical view: same
  shader path and same numbers; the target is no difference.
- The nine presets with a `channelMix`: a layer's band may be a saved blend of
  filters, marched as one band with one averaged opacity, exactly as now. These
  presets keep their blends, so they stay identical. The user can split a
  blend into separate layers; that marches once more, after which weights
  change at once. Splitting changes the
  picture, because each filter then has its own opacity. Largest change behind
  dust of optical depth 0 to 5 in V, calculated for one
  source at mid brightness, in display levels of 255: `phangs_jwst` 11,
  `roman_wfi` 10, `jwst_nircam_sw_lw` and `phangs_hst` 6, `phangs_miri` 4,
  `jwst_miri` 3, `wise_press` 2, the two GALEX presets 1.
- `hst_true_halpha`: the H-alpha line stays inside the red band by default,
  as now. Made into its own "lines only" layer it is a fourth layer.

### Defaults

A: bands, colours and curve published. B: bands and colours published, weights
or curve ours. C: our rule. Rows marked * are new; the rest exist.

| Composite | Red / green / blue | Curve | Level | Source |
|---|---|---|---|---|
| SDSS | i / r / g | asinh on mean brightness, Q 8 | B (preset weights are ours) | Lupton et al. 2004, astro-ph/0312483; SkyServer mapping, sdss4.org/dr17/imaging/jpg-images-on-skyserver |
| Legacy Surveys | z 2.2 / r 3.4 / g 6.0 | +0.03, asinh(20 I)/sqrt 20 | A | legacypipe `sdss_rgb` (recorded as verified in `registry.json`) |
| Pan-STARRS | y / i / g | not published | B | PS1 image cutout service (`registry.json`) |
| HSC, Rubin | i / r / g | Lupton-type; constants not published | B | hscMap; Rubin DP1 colour maps (`registry.json`) |
| DES, KiDS, CFHT | i / r / g | asinh | C | none found |
| Gaia | RP / G / BP | not published | B | ESA EDR3 sky in colour: total, blue and red light; channel order from a secondary source |
| Hubble broad band | F814W / F606W / F435W | asinh, then our press fit | B | chromatic order: Rector et al. 2007, astro-ph/0412138 |
| Hubble narrow band * | [S II] F673N / H-alpha F657N / [O III] F502N | per layer | B | Hester et al. 1996; NASA 2014 WFC3 release of M16 |
| JWST (`jwst_nircam*`, `jwst_miri`, `jwst_feast_rgb`) | longest red, middle green, shortest blue; extra filters orange, teal, purple | per layer | B | NASA, "How are Webb's full-color images made" |
| JWST MIRI four layer (`phangs_miri`; today without the brightness layer) | F2100W red, F1130W orange, F770W cyan, F1000W brightness | per layer | B | Lee et al. 2023, figs 7-8 (recipe only) |
| Euclid | H / Y / VIS, VIS optionally as brightness | asinh | B | Cuillandre et al. 2024, arXiv:2405.13496 |
| Roman (`roman_fornax_rgb`) | F213 / F158 / F062 | press fit | B | NASA Fornax A release |
| Roman others, Roman + JWST | longest to shortest | asinh | C | none found |
| 2MASS | Ks / H / J | linear or asinh | B | IPAC 2MASS gallery |
| VISTA | Ks / J / Y | asinh | C | none found |
| DIRBE * | 3.5 / 2.2 / 1.25 um | ours | B | NASA Multiwavelength Milky Way |
| GALEX | NUV / 0.8 NUV + 0.2 FUV / FUV | asinh per band | A (scale not given) | Gil de Paz et al. 2007, astro-ph/0606440, sec. 4.1 |
| WISE (`wise_press`) | 22 red, 12 green, 4.6 cyan, 3.4 blue | ours | B | WISE all-sky gallery, wise.ssl.berkeley.edu/gallery_allsky.html |
| WISE without 22 um (`wise`) | 12 / 4.6 / 3.4 um | ours | C | none found |
| Spitzer IRAC (`spitzer_irac`) | 8.0 / 4.5 / 3.6 um | asinh | C | no recipe confirmed |
| Spitzer plane * | 24 / 8 / 3.6 um | ours | B | ssc2008-11a (GLIMPSE and MIPSGAL) |
| IRAS * | 100 / 60 / 12 um | ours | B | NASA Multiwavelength Milky Way |
| Herschel (existing) | 250 / 160 / 70 um | ours | B | Li Causi et al. 2016 (SPIE; Hi-GAL plane viewer) |
| Herschel plane * | 350 / 160 / 70 um | ours | B | ESA 57756; Molinari et al. 2010, arXiv:1005.3317 |
| Planck single band * | one colour map | log10((y + sqrt(y^2+4))/2), that is asinh(y/2)/ln 10 | B (colour points ours) | Planck high dynamic range palette, 22-353 GHz |
| ROSAT * | 0.25 / 0.75 / 1.5 keV | ours | B | NASA Multiwavelength Milky Way; Snowden et al. 1997 |
| eROSITA * | 0.3-0.6 / 0.6-1.0 / 1.0-2.3 keV | ours | B | MPE eRASS1 press kit (the DR1 half-sky maps use 0.2-0.5 / 0.5-1 / 1-2) |
| Chandra centre * | 1-3 / 3-5 / 5-8 keV | ours | B | Chandra 2002 Galactic centre release; Wang et al. 2002 |
| Fermi-LAT * | 0.3-1 / 1-3 / 3-300 GeV | ours | B | gamma-sky.net, arXiv:1709.04217 |
| Low radio * | 72-103 / 103-134 / 139-170 MHz | ours | B | GLEAM first catalogue picture, ATNF |
| Haslam 408 MHz * | one colour map | log | C | the map is published; no colour recipe found |
| 21 cm * | one colour map of brightness | log | C now | HI4PI (2016) uses hue for gas speed and brightness for intensity; the line is drawn now, but not its speeds |
| CO 2.6 mm * | one colour map | log | C | no recipe confirmed; waits for the line |
| Any other set | our rule | asinh | C | below |

**Our rule**, for bands with no recipe: sort by wavelength; the longest is red
(hue 0), the shortest blue (hue 240), the others evenly spaced between them in
order; each layer normalised by its own meter; add; asinh. One band alone is
neutral grey until a colour map is chosen. It follows the chromatic order of
Rector et al. 2007 sec. 3.2.1, extended beyond visible light, and is labelled
"Almagest default".

## 13. Starlight on dust

Code: `engine/volume/starlight.ts`, `engine/volume/shaders/starlight-fill.wgsl` (the table),
`engine/volume/shaders/starlight.wgsl` (bands and eye), `engine/volume/shaders/starlight-view.wgsl` (read by
the march).

**The fault it replaces.** Eight point lights close to the plane stood for all
stars, each dimmed along one straight line. Near the plane such a line stays
inside the dust for kiloparsecs: the light on dust at the mid-plane was 0.0 to
0.03 of the right direct value at seven of eight test places in the Milky Way
scene. Their heating also followed the displayed band, and the total was
2.0 x L_r instead of the catalogue's own light.

**The table.** One per galaxy, in the galaxy's frame, filled once per scene
version; the camera and the displayed bands play no part.

- 64 arm phases x 64 log radii (40 pc to 40 kpc) x 12 heights above the warped
  dust plane. Four heights a side follow the molecular layer's rms height at
  that radius (a fixed scale doubled the light absorbed near the centre); two
  more are spaced evenly in log height up to 6 kpc, because the layer is a few
  parsecs thick at the centre and the dust above it reaches kiloparsecs.
  Light is interpolated times r^2 + (570 pc)^2, r the distance from the centre.
  With all twelve on the layer, the bulge's light 2.5 kpc above the centre was
  10 times too bright and drew a vertical beam edge-on; now within 12 %.
  Light of the young stars there is still low, 0.5 at 2.5 kpc and 0.2 at 5 kpc:
  the fill's rays step across the thin disc from so far away.
- Four age groups (young; field; thick disc; bulge, bar and halo) at four dust
  opacities (0.1, 0.6, 1.7 and 4.2 times V's), each as its mean and its first
  and second direction moments, 16 bits a number: 14.2 MB per galaxy.
- Rays run through the mean dust, clumped gas included at its mean, of every
  galaxy in the scene, and take the stars of every galaxy. So one galaxy lights
  and shades another's dust.
- Two orders of scattering follow, each reading the last one's table as its
  source, with the opacity k (1 - albedo g) for light already scattered. The
  second order stands for all later ones as a geometric series. True
  absorption is k (1 - albedo).

**Bands.** When the bands change, one pass weights groups by the populations'
band light and interpolates ln(light) against ln(1 + 3k). Heating uses weights
of its own: the absorption of the grain model over each population's spectrum
from the catalogue, 0.09 to 10 um, never the displayed bands.

**The eye.** One pass evaluates scattered light toward the eye (mean, first and
second moments, and one forward beam for the bulge) and the dust's infrared on
96 x 64 x 32 cells around an axis through the eye, or through the galaxy for an
eye outside it. Each cell has one direction to the eye, so the table holds for
every view direction. Its heights follow the dust, not the screen: the cells of
the old view-aligned grid were the horizontal lines above and below the plane.
The march takes one texture sample per step, as before.

**Compact H II regions.** Their stars lit no dust. Within a reach of 1.5
molecular heights (at most 5.5 of their own sigma) each now lights its
surroundings as a closed form at the ray's crossing, with its own light and
distance. What those surroundings do not absorb joins the young group, so it
counts once. The surroundings are even dust and scatter evenly in direction.

**Galaxies pulled apart.** A tidal map is reduced to its rigid core
(`placement.ts`) for dust, gas and stars alike. The table follows that same
placement and is filled again when it changes. Where galaxies overlap,
their tables are averaged by the dust each is likely to have there: both hold
all the light, but each is fine only along its own dust layer. A stream or tail outside
its core has no dust in the tree and is not lit.

**Measured** (Milky Way scene, M3 Pro; march at 1280 x 860, GPU time alone).

- Absorbed share of the light at the four opacities, GPU table against the CPU
  solver with the same rays: within 2 % for all four groups (young 0.071,
  0.172, 0.361, 0.734). The solver itself is 0 to 8 % above a photon run.
- Fill 0.5 to 1.1 s in slices, longest 0.05 to 0.14 s; the old scene stays up
  meanwhile. Two galaxies: 2.3 s, longest slice 0.24 s; 16 to 34 s on a busy GPU.
  A band or camera change costs only the two small passes.
- March: 28.0 ms against 26.0 tilted from outside; edge-on 53.4 against 55.9,
  within the scatter. The table sample is at most 0.7 ms of it. From inside,
  one usable pair: 26.6 against 29.2.
- Memory per galaxy (by size): 14.2 MB table, 3.1 MB bands, 1.6 MB eye. The
  light bricks it replaces took about 25 MB a scene at 1536 slots, the grid
  1.5 MB. The fill needs 37 MB more per galaxy while it runs.

Bulge and bar light reaching five places, rays without dust against an exact
integral, in four presets (spiral, barred, M 33, Milky Way): 95 to 102 % and 93
to 106 %.

**Assumed.** Starlight moves through the mean dust, not between its clumps.
One spectrum per age group is shared by all galaxies of a scene. Dust glow does
not heat dust, there is no floor from the microwave background, and the dust
spectrum depends on the absorbed power but not on its colour.

### Strands in their own shade

The table holds the light in evenly spread dust. Real dust lies in strands: their insides are darker than the
mean, the gaps brighter. A Monte Carlo of the noise in slabs (depth 1, 2.5 and 5 at V face-on; B and R; stars 100 and
300 pc high) gives the light where the dust is, over the table's, by density over the mean:

| depth, band | <.3 | .3-1 | 1-3 | 3-10 | 10-30 | >30 |
|---|---|---|---|---|---|---|
| 1, B | 1.12 | 1.05 | .98 | .92 | .85 | .74 |
| 2.5, B | 1.33 | 1.17 | 1.02 | .89 | .73 | .53 |
| 5, B | 1.73 | 1.42 | 1.14 | .90 | .62 | .38 |
| 2.5, R | 1.17 | 1.08 | .99 | .91 | .81 | .67 |

`dv_step_light` uses (density / mean)^-e, e = .053 (k tau_V)^.75: within 10 % rms, 27 % at worst. The total scattered
light was right within some 3 % without it; lanes over clear at depth 2.5 were .72 in g against .65. With true
scattering angles kept the reference is the same. The fit is for the first noise form (one sum a band); another
form needs its own. The mean of the law is a little under 1 over a resolved strand field: up to a tenth of the
scattered light at depth 2.5 in B.

### The dust's red glow

Dust turns part of the ultraviolet and blue light it absorbs into a band at 0.644 um (`RED_GLOW`, spectra.ts). Its
power is summed over the same spectra as the heat, one more layer of the table, and leaves the infrared. Yield 7 % of the
photons: 10 +- 3 % (Gordon+1998, astro-ph/9712032, Pioneer at high latitude), 7 and 2 % from Chellew+2022 (2201.01378,
south and north). That is about 1.8 % of the absorbed power. The Pioneer check is therefore not independent of it. The dust
close round compact H II regions, drawn apart, does not glow yet.

## 14. The gas disc between 0.35 and 10 kpc

Seen from outside, the dust was four wire-thin even arms on a disc of small
dark dots. Measured on the face-on dust column of the Milky Way scene:

- **The wires** were one term of the gas map: 14 % of the atomic gas in a sheet
  one map cell wide on an exact log spiral. That share comes from a
  one-dimensional shock model; in three dimensions such a sheet folds and tears.
- **The dots** were the turbulent field alone. Its longest period is 0.35 kpc,
  and nothing filled the scales between that and the arm spacing.
- **The mean was right**: the column with the field over the column without is 0.995.

`makers/galaxy/physics/gas/disc-structure.ts` now gives one seeded field to the gas map (CPU and GPU),
the 64-bin mesh, the clouds and the young stars, so they stay together:

- **Wander.** Arms leave their log spiral by a random distance with an rms of
  336 + 36 (R - 8.15) pc, the scatter of Milky Way masers about their arms
  (Reid+2019, measured). 95 pc of it at the Sun is the thickness of the lane
  (assumed), which the molecular and the cold atomic front share.
- **Patches.** Ridged noise with periods 8, 4, 2, 1 and .5 kpc (none longer than the
  orbit round the centre), wound by the strain of one epicycle (derived), with a
  power slope between the LMC's and M31's (measured). Every ring keeps its mass, so the radial profiles do not move.
- Within about 0.3 kpc of the Sun both fade out: named clouds stand there, at
  .12 to .4 kpc. The fade was .8 kpc and left the Sun too smooth.

| Face-on dust column, now | 3-7 kpc | 7-12 kpc | measured |
|---|---|---|---|
| spread at 167 pc, ring means removed | 0.31 dex | 0.25 dex | M31 0.26 (160 um), 0.20 (A_V) |
| spread below 167 pc | 0.18 dex | 0.11 dex | LMC 0.19 |
| slope of the power, 0.15-1.5 kpc | 2.14 | 2.27 | LMC 2.18, M31 2.46, M33 1.11 |

Before this section's work the slope was 1.55 and the spread 0.18 dex, over 4 to
12 kpc. Sources: Koch+2020 (1912.09459), Utomo+2019, Berkhuijsen & Fletcher
2015. The strength of the patches was **set** by looking at the spread; the
slopes are results. M33 is flatter than any setting here gives.

**The gas turns against its winding.** Trailing arms run outwards in the
direction of `winding`, so the disc turns the other way. The arm's wake, the
winding of patches and holes, and the frame of the map had the opposite sign:
gas was drawn upstream of its arm and patches as leading arms, which made the
disc a net of round cells. Stars, clusters, H II regions, the bar's flow and the
shear of the small dust pattern already had the right sign.

**Feathers** (`makers/galaxy/physics/gas/feathers.ts`). A lump in the arm keeps the gas's speed along
the arm and sheds gas that then circles at its own radius. The curve it draws
leaves the arm at right angles and trails with the shear (Kim & Ostriker 2002),
so there is no free angle. Spacing 0.36 + 0.073 R kpc (Mandowara+2022, table 4
without held-out galaxies). Reach (0.3 to 0.95 of the gap, at most 3 kpc),
contrast (0.8 to 3.2) and thickness (100 pc at the Sun) are assumed. They cost
the march nothing: they are in the map.

**Atomic or molecular.** Each ring keeps its measured H2 and HI. Inside a ring
H2/HI goes as (column / shielding column)^1.3; the index is Gnedin & Draine
2014 (1406.4129, eq. 9: 1.26 at the Sun's ultraviolet, 1.35 at ten times it),
the column is solved per ring. The relation was fitted at 0.5 kpc and coarser;
its use on 0.1 kpc cells is assumed. A denser cell also holds more of its H2 in
clouds. Below a map cell both phases still share one pattern.

**Largest eddies** are 3.7 times the molecular layer's rms height (350 pc at the
Sun, assumed to hold elsewhere), so the thin inner disc has finer grain, without
an edge.

**Complexes.** Gas gathers into few large and many small complexes, 0.3 to
2.3 kpc across before shear, by the mass spectrum of the Milky Way's clouds
(dN/dM ~ M^-1.6, Rice+2016 1602.02791, at one surface density). They hold 0.3
of a ring's gas at up to four times the gas around: assumed. The lognormal
patches are weaker in return (0.2 and 0.3 in ln).

**Shells.** The rim of a superbubble hole is broken: from nothing to about three
times the even rim along it.

**Bars.** Two lanes on the bar's leading sides follow the ridge of the bar's flow
and turn through a quarter circle into the nuclear ring (150 pc in the Milky
Way, measured). They hold about half the ring's cold gas in 50 to 110 pc
(1 sigma); each has its own gaps and bulges, short feathers on the side the gas
comes from, and fades where the arm begins. All of these sizes are assumed, as
linear orbits cannot shock.

**Gas swept from the bar.** The molecular gas between the nuclear ring and the
bar's end is emptied by 1 - exp(-strength^2 x age / 0.43 Gyr); the time is from
simulations (Khoperskov+2018: star formation down tenfold in under 1 Gyr), the
square because a lasting torque is second order in the force. The emptied shape
is the Milky Way's measured one in bar lengths, so the Milky Way is no test of
it. M31 is a weak one: with its 4.6 kpc bar the law leaves little gas inside
3 kpc, where its CO begins. It also puts a twentieth of the gas in the nucleus,
more than M31 shows. Age: 8 Gyr unless given (`barAgeGyr`; Sanders+2024 for the
Milky Way). Atomic gas is not swept.

**Mergers.** These maps are each galaxy's own disc. A tidal map is cut to its
rigid core, so tails carry no gas or dust, and the inflow to the centre only
raises the star formation, not the gas map.

**Height.** The small pattern is read at the height above the warped midplane
(`dust_point`), so a change of warp carries the structure with the disc.

The map's rows are stored in a frame wound half as much as the arms. In the old
frame the height of the plane at the Sun read 48 pc off after interpolation; now
21 pc with the plane at the Sun set to z = 0, as its height is measured from it.

**Edge-on.** The hard vertical end and the bright steps were the same wires seen
along their length. The radial profile already fell off smoothly. The Milky Way
had no warp; it now has the Cepheids' (Skowron+2019, z = 0.0152 (R - 8)^2 kpc
about nodes at -28 degrees), bent over beyond 20 kpc to stay near the atomic
warp's 1-2 kpc (Levine+2006; the bend is assumed).

**Small dust pattern** (`makers/galaxy/physics/dust/gamer.ts`, `shaders/dust-field.wgsl`). Real clouds are
threads; the old noise drew sheets, seen as round cells.

- *Lines.* Each band of four octaves makes two sums (octaves 1 and 4, 2 and 3).
  The density peaks where both are near zero, on a line. One sum gives a
  surface. Same number of texture reads.
- *Strands follow strands.* A finer band is read at a place shifted by the
  coarser band's sums, so thin threads run along thick ones. The shift (.03 of a
  period) is assumed; at .1 it combed every named cloud one way, because a cloud
  is small beside the coarsest band and is squeezed evenly by it. It lengthens the strands but not the count of small closed
  loops: in a CPU preview .24 with it and .20 without, per ten smoothing lengths
  squared at 5 pixels. Planck and Herschel clouds have .00-.16.
- *Path.* A named cloud is read once for its whole depth, so each octave keeps
  amplitude x (path / period)^-.1. The value is set on Planck's Ophiuchus: rms of
  ln column .09, .11, .14 at 1-2, 2-4, 4-8 pc; ours .08, .12, .15. An earlier
  power of .5 wiped the clouds smooth.
- *Which gas is stirred.* Diffuse molecular gas is cold and takes the full
  turbulence of its own temperature. Only warm gas is calm.

- *Shear by size.* An eddy is wound by the disc only for its own turnover,
  size^(2/3), so small strands are not all drawn out one way. The clouds near the
  Sun showed combs of parallel stripes before (taken from `exp/nebulae`).

**Against the measured 3D dust near the Sun** (Edenhofer+2024). Our copy of that
map is partial: 69 to 422 pc from the Sun. Ring 100-320 pc, spread of ln density
at 30, 60, 120, 240 pc: map .20, .33, .45, .47; ours, mean of 12 places on the
Sun's circle, .21, .28, .29, .27. Ours lacks strength at 100-250 pc. A bent layer
is not the reason: the map's midplane moves by 34 pc rms, and setting each
column straight takes away only 5 % of the spread. Neither does M31 forbid more:
seen with its own beam (170 x 785 pc; Berkhuijsen & Fletcher 2015) our column
spreads .23 dex in the ring and .28 inside, against M31's .18-.26 and .25, and that
beam cannot see 100-250 pc. With a round 167 pc beam the map gives .23, ours .15
with a scatter of .08 from place to place.

**Stellar bars** (`makers/galaxy/physics/stellar-bar.ts`). They were needles with straight
sides. Now Sersic light (n .72) on boxy ellipses (c 2.7) with axis ratio .37,
ending in nothing: medians of 291 galaxies (Gadotti 2011, 1003.1719). Half the
light lies inside .41 of the length, read from his histograms. The Milky Way
takes .28 (Wegg+2015, thin component).

**Height of the stars.** The smooth disc was drawn at half to two thirds of its
height: a measured scale height, 300 pc in the Milky Way, was used as the z0 of
sech^2(z / z0), whose mean height is only z0 ln 2. Now z0 = scale height / ln 2, as
the gravity on the gas layers already had it. The same for the thick disc and the
bar; the bulge was right.

## 15. Gas in mergers (proposed, not built)

**What is known now.** `TidalMap` (makers/galaxy/scene/deformation.ts) moves any point of a
disc to its place in the merger: a smooth map with exact derivatives over 26 x 72
nodes a disc, with the phase of torn rings (`psi`) and the settling into the
remnant, where gas takes a disc and stars a spheroid. Stars, clusters and packets
already go through it. The march, the node bounds and the starlight table use
only the rigid core. Counted for the Antennae preset (gas of both discs):

| time | gas more than 2 kpc from where it is drawn now | torn off | on 1 / 2 / 3 / more sheets |
|---|---|---|---|
| 3 | 0.06-0.14 | 0 | 1 / 0 / 0 / 0 |
| 10 (the preset) | 0.93-0.95 | 0.39-0.41 | .62-.68 / .15-.18 / .06-.08 / .10-.13 |
| 25 | 0.84-0.90 | 0.40-0.44 | .57-.62 / .21-.24 / .09-.14 / .05-.08 |

A sheet is counted per half-kpc cell, two if the gas in it came from places more
than 2 kpc apart.

**The backward map was tried on the CPU and dropped.** Bricks that hold, for each
texel, where its gas came from need the map inverted. At 10 Myr and .5 kpc nodes:

- 869 and 647 bricks take 2.0 and 1.5 million map calls, 7.5 and 5.8 s of
  JavaScript; at .25 kpc four times the bricks and 23 and 18 s.
- Half of the texels come back within one gas-map cell. A tenth miss by more than
  .4 kpc, and a quarter find no origin at all (16 % at .25 kpc).
- 42 to 47 % of the texels move by more than half a cell each frame, so nearly all
  of it is refilled at every step.

Torn gas has no smooth inverse to find. At 3 Myr, before tearing, 98 % was right.

**Parcels go forward instead** (CPU test in `tools/spectrum/merger/`). The disc is cut
into parcels no wider than .7 texel where they land. Each goes through `TidalMap` once and leaves, on
the texels round its new place, its mass and its mass times the linearised place
of origin, with the square of that place. A texel then holds the gas that is
there, and where it came from as a mean and a spread. Gas is never lost: what is
laid down is the parcels' own mass.

- The pattern is read at the mean origin and fades to plain gas as the spread
  nears the pattern's size. Where strands from many places meet there is no
  pattern to inherit; local turbulence makes a new one within a turnover.
- 10 Myr, .5 kpc: 404,000 and 285,000 map calls, 886 and 671 bricks, no texel with
  gas and no value. 30 % of the gas has a single origin (spread under .5 kpc), and
  there the origin is right to .04-.08 of a map cell at the median. At 3 Myr all
  of it has, with 59,000 calls.
- Mass drawn over mass of the parcels at 3 Myr: .991, the same within 8 kpc, from
  8 to 20 and beyond. The missing .9 % is not traced yet.
- Over 19 playback frames the drawn gas changes less from frame to frame than the
  parcels do (second difference .056 against .121 at the median, .54 against 1.02
  at the 99th percentile).
- The flow is followed out to 1.1^8 = 2.1 times the old edge. Before, 54 % and 29 %
  of the discs' atomic gas lay beyond the last ring and copied its motion, and the
  parcels stopped at 25 kpc where the gas still had weight: a hard rim at 3 Myr.

**On the GPU** (on paper; no shader yet). Portable WGSL has no atomic floats. Two
ways: add in fixed point with atomic integers, or sort the parcels into bricks and
let each brick sum its own in floats. The first is chosen. The sort needs three
more passes, and each texel would then test every parcel of its brick, about ten
times the arithmetic.

- *Numbers.* Six `atomic<i32>` a texel: mass, mass x origin (three, from the
  parent node's own origin, over its reach, so within -1 to 1), mass x origin squared,
  and column. A weight of one parcel is 2^20. A texel overflows at 2,000 whole
  parcels on it; a first pass that only counts sets the scale lower for
  such a scene. The origin of a texel with a hundredth of a parcel is still good
  to a few parsecs.
- *Memory.* 1,557 bricks of 8^3 with a halo are 1.6 million texels: 37 MB while
  filling, then 12 MB as rgba16float. The fixed-point buffer is freed.
- *Passes.* Count and list the touched nodes; lay the parcels down, 27 texels
  each (about 110 million integer adds); turn sums into means. The second is cut
  into slices of 5 ms like the light fill. Its time is not measured and decides
  how smoothly the timeline plays.

**Same tree.** The bricks hang on the octree's own nodes as the existing
"preimage components" (vt_tables rows 145-168, up to four a system, summed by
`vt_gas_direct`), but per node and not per system. Identity and rigid galaxies
write no brick and keep their present rows. No second tree.

**What else assumes a rigid disc.** Node bounds (`vt_bound_disc` already refuses
any other frame, so such nodes take the general bound; it must read the gain),
which nodes exist (the tails need nodes), and the starlight table: its grid
follows the core, so tails would be lit by the core's falloff. First version:
tails take the light of the table's edge plus their own young stars. A tail's
own old stars are left out there, to be measured before a finer answer.

**Gas driven inward.** The simulation moves 10 x 40 sticky gas parcels a spiral.
Their radii against the undisturbed ones give the share that has sunk, ring by
ring. It enters `GasProfiles` as the bar's sweep does: taken from the rings,
laid in the nucleus, total kept, times the gas the burst has left
(`gasFraction`). 400 parcels are noisy, so one smooth curve is fitted. The maps
are rebuilt as for any edit.

**Regions, birth clouds, drifted stars.** Points take the forward map at their
own place, as stars do; their size takes its local stretch only up to the age of
the region. Same call, so they stay on their gas.

**Cost of the march.** Undisturbed: no brick, no read, and the shader branch is on a
flag the system row already has. Disturbed: one more texture read a sample.

**Tests.** Zero companion mass gives today's digests. Mass in tails and discs
against the parcels' own. No step across brick faces. No flicker over 20 time
steps at playing speed. Pictures: the Antennae only.

## 16. Light of young stars against a published population

Stars younger than 100 Myr are born once, from the galaxy's star formation rate,
and each age is drawn in one place: its H II region, its association, or the thin
disc (`youngPlace`). Before, regions, associations and disc each had their own
light, and the galaxy held about a fifth of what its rate makes.

r light in L_sun per M_sun **formed** (Kroupa 0.08-120 M_sun, solar, no dust),
averaged over star formation that has been steady for the time given:

| steady for | 1 Myr | 3 | 5 | 8 | 12 |
|---|---|---|---|---|---|
| FSPS (python-fsps 0.5.0, MIST, C3K) | 32.2 | 32.9 | 55.6 | 70.6 | 59.7 |
| the same, read at our eight ages only | 27.1 | 31.8 | 54.3 | 66.0 | 56.2 |
| our table | 26.2 | 28.9 | 42.0 | 59.6 | 50.0 |
| drawn: Milky Way / spiral | | | | | 52.6 / 45.7 |

Per surviving mass FSPS is about 10 % higher at 12 Myr. In the far ultraviolet
FSPS gives 136, 159, 162, 129 and 99; the scenes draw 92 and 88 over 12 Myr.

- **Coarse ages** cost 2-7 % beyond the first Myr, 16 % in it. The rest of the
  12-24 % gap is in the table itself, mostly near 3.5 Myr where FSPS turns its
  massive stars red (45 against about 90). The table's own build is not recorded, so the
  gap is left and not scaled away.
- **Same stars.** At 1, 2 and 3 Myr the regions' lines need .62, .65 and .91 of
  what the drawn stars give off, so no nebula outshines its own cluster.
- **Total light** against before: far ultraviolet 1.97 (Milky Way) and 1.87
  (spiral), B 1.07 and 1.05, V 1.01, r .99. The total in r is an input, so the old
  disc gives way by what the young stars add.
- **Where, by age** (`makers/galaxy/physics/young-stars.ts`). One law of births gives every age
  its place. Groups form at the clouds' sites, in proportion to molecular gas, with
  masses M^-2 from 1e3 to 1e5 M_sun (the top is assumed), so 20,000 to 40,000 of them in
  our scenes. Each is then moved for its own age: rotation past the arm, and the
  epicycle of its cloud's random speed (7.8 km/s, Stark & Brand 1989).
  - *Knots*, under 10 Myr: still beside the gas.
  - *Skirt*, 10-100 Myr: its stars leave at 3 km/s and shear into short streams,
    a smooth blue band downstream of the lane.
  - *Middle*, 100 Myr-1 Gyr: a thin layer with broad arms, deeper than the old
    stars' by what their lower random speeds allow in the same wave (Lin & Shu's
    reduction factor; speeds by age from Aumer & Binney 2009).
  - *Older*: the disc, with broad arms at the measured depth. Arm to interarm at
    2 um is 1.32 in the Milky Way (Drimmel & Spergel 2001) and 1.8-3 in M51 (Rix &
    Rieke 1993). It was 7 with a cusp, for all ages alike, plus a noise texture
    that old stars do not have. The rule between the two galaxies is assumed.
  Knots, skirt and middle have their own spectra (populations 5, 7 and 6).
- **How much, by age** (`makers/galaxy/physics/star-history.ts`). The gas sets the present rate.
  Earlier rates, and the radial shapes of the middle and old stars, are the mean of
  the census galaxies (`census/`, taken unchanged) of the same stellar mass, rate and
  bulge share. The reader makes three choices of its own:
  - Births are read, not light: the census counts the r light of ionised gas with the
    youngest stars, which here belongs to the H II regions (9.9e8 against 5.7e8 L_sun
    per M_sun/yr).
  - The present rate is the mean of the last 10 Myr, the rate H II regions show. With
    the census's own latest step, the starlight (not the lines) of a quiet galaxy's
    regions came out too bright for its gas: 4.4 times in M31.
  - The pool of 1,200 galaxies is baked (67 kB); drawing it took 0.1-0.4 s.
  Milky Way: births .90 (10-100 Myr) and 1.24 (100 Myr-1 Gyr) of today's rate; scale
  lengths 1.28 and .92 of the disc's. Not read: the census's clumping, drift, height
  and metals.
- **Groups near the camera** (`makers/galaxy/subsystems/near-groups.ts`). The same groups are drawn as
  stars where their stars can be told apart, and as glow elsewhere. Members are drawn at
  random from the one luminosity function of their age, whatever the group weighs: a group is
  a part of a complex, and its size is ours. (Before, no star could outshine its group. The
  glow gave up the share of a group of 1,500 M_sun, but most hold .65 of that, so the points
  came out 4 % faint, 9 % in places.) They lie in clumps of dimension 2.3. What becomes dots
  leaves the glow, by apparent brightness, so nothing pops. Points over the glow they replace:
  .991 over 12 seeds at 9 places, scatter .035 from place to place, the luck of a few supergiants. A worker makes the list for the whole sky and keeps groups that stay in
  range; the frame copies the last finished list. 13,000 dots at the Sun, 24,000 to
  42,000 in the ring and inner disc, of 65,536 at most.
- **Assumed:** a fifth of a young complex lies outside its gas; half of an
  association is gone by 36 Myr (this decides which rows can be seen as objects).

**H alpha.** Kennicutt & Evans 2012: 1.86e41 erg/s per M_sun/yr when hydrogen takes
every ionising photon. Of ours, half of .65 is absorbed in the regions, the other
half escapes them and lights the diffuse gas (`DIG_FRACTION` .5, assumed; in the
Milky Way the layer follows the measured WHAM column), and .35 is lost to dust in the
regions or leaves the galaxy. The photons drawn in regions and in the diffuse layer
add to the .65, so an escaped photon is neither lost nor counted twice. The .65 is
assumed and lives in one place (`ABSORBED_SHARE`, makers/galaxy/physics/gas/ionisation.ts). `exp/nebulae-next`
measures both parts from its maps (7-37 % escapes with age, 21-52 % goes to dust with
brightness; Binder & Povich: about a quarter and a third); its laws replace the .65
and the .5 when it lands. The gas of every disc now gives .649 of the full relation before
the disc's own dust. It was .649 in the Milky Way and .546 elsewhere (.48 in the
barred scene), because the young-star slider scaled the photons a second time. The
lines as drawn sum to .61-.63: a few regions reach the most their stars can give.

**Births on dense gas.** Over 40 seeds, sites on H2 denser than their ring's mean,
arms and lanes alone: .73 in the spiral (.67-.82), .63 in the barred disc (.51-.76);
at random places .29 and .31, never above .38. Counting the finer patches as well
changes the medians by less than .01.

## 17. Where the march takes its light

- **Starlight on dust**: the table of section 13, for every camera.
- **Dust's own infrared**: a table in the galaxy's own coordinates, 96 x 64 x 32 a
  system, summed toward the eye. It replaces the screen's froxel grid and that
  grid's fill pass. A picture kept for far galaxies (`engine/volume/closure.ts`) refills it
  for its own camera; it is not refilled while the eye and bands stand still.
- **Filter layers** (`light-layers.ts`): one march carries any number of channels. Each
  layer stacks its own rows of that table. Step length follows the most opaque
  channel, and structure is kept for the clearest one.
- **H II regions**: gas light has three parts, ionised, diffuse and 21 cm, each with
  its own spectrum. The warm dust of a region is spread along the chord with the
  light of its cluster, so it has no edge.
- **Noise table** (`gamer-lut.r16f`): each octave has its own shear frame. The CPU twin
  agrees with the GPU to 8.2e-5, 1.3e-3, .026 and .30 at the 99th percentile of the
  four bands, where one f32 step of position already moves them by 4.1e-5, 7.7e-4,
  .017 and .18.

### Calm warm gas follows the large eddies

This was the setting of the two-sum noise. With the one-sum noise the calm share is off (VT_CALM = 0): the pictures it was chosen on
were drawn so. The two have not been compared on that noise.

The warm atomic gas keeps a calm share (gas-maps.ts CALM). That share used to take
the noise's mean, so at 60 to 240 pc the dust was much too even: seen from the Sun
the plane was a flat belt. It now takes the first band of the noise alone (350 to
44 pc) and stays free of the fine filaments. No extra texture read. Spread of
ln density per octave of scale within 390 pc, at 30 / 60 / 120 / 240 pc, and in all:

| | 30 | 60 | 120 | 240 | all |
|---|---|---|---|---|---|
| Dust map of Edenhofer+2024 (measured) | .20 | .32 | .43 | .49 | 1.57 |
| before | .19 | .22 | .19 | .19 | .84 |
| now | .27 | .34 | .32 | .30 | 1.27 |

The CPU trial averages seven places at the Sun's radius. 120 and 240 pc are still
too even by a third: the noise has no octave above 350 pc.

### How often a step reads its dust

A step near the Sun is some 190 pc long, the strands it crosses a few pc. One read a step makes those strands noise: against a march with sixteen times finer steps the plane came out 16 % too bright, and the picture's detail matched it with r = .1-.6. `dust-reads.wgsl` is the one rule for all marches, set by `DV_READS` (now one read a step, until the films are judged; the candidate is share .03): light, the gas maps and starlight are read once a step, dust once for every `share` of the light in front that the step may change (k dtau e^(-k tau)), at most 64 times, never closer than a pixel. Both depths are taken without the noise; with the depth really met, the count jumped with the jitter and patches flickered.

Tested on the processor (twin of the march, rays 90 % through our own gas maps; dark lane, b 4, b 12). Reads a ray, mean and dearest tenth; flicker is the 99th centile of the change from frame to frame that the fine march does not have, in steps of 8 bits at mid grey, one frame alone; match is against the fine march's detail:

| | reads | light | flicker | match at 2-4 / 4-8 / 8-16 px |
|---|---|---|---|---|
| one read a step | 33, 39 | 1.16 | 20.5 | .14 / .42 / .56 |
| share .02 | 72, 85 | 1.02 | 21.2 | .59 / .80 / .96 |
| share .03 | 60, 66 | 1.03 | 23.4 | .55 / .76 / .94 |
| sixteen times finer steps | 740, 773 | 1 | (its own change: 9.8) | 1 |

## 18. Mass and light of a disc

A scene states its r light, or its stellar mass, and never both. The two were tied by a
fixed share of recent light, while the stars under 1 Gyr were drawn at the rate of
the scene's own gas. In a star-forming disc that light came out of the old stars': the
Milky Way's old disc held two thirds of its mass at the oldest age there is.

`lightOfMass` (galaxy-model.ts) now adds the light of the last Gyr to that of the old bulge
and disc, and `stellarBudget` inverts it. Masses are on the Kroupa scale, as the rates
were already (.59 of the table, before .70 for a diet Salpeter). A bar's light leaves the
disc inside the bar's own reach only (stellar-ages.ts sweepBar); before, the whole
disc was dimmed by it.

| | before | now | measured |
|---|---|---|---|
| Starlight column at the Sun, L_sun/pc^2, B / V / I | 19 / 15 / 17 | 24 / 21 / 24 | 25 / 24 / 30 (Flynn+2006) |
| its B - V | .43 | .49 | .57 |
| M_r of M33 | -18.8 | -19.4 | about -19.3 |
| M_r of the LMC | -18.1 | -18.7 | about -18.6 |
| M_r of M51 | -21.1 | -21.6 | about -21.7 |
| M_r of M31 | -21.9 | -22.0 | about -21.9 |

The magnitudes are RC3's V made face-on and dust-free by hand, good to .2. None of
this was fitted to them.

Open: the plane is still too blue. Gaia's summed BP - RP (AB) within 1 degree of the plane at
longitude 10 to 30 is 1.2 to 1.5, the model's .75; at 9 degrees 1.0 to 1.3 against .8. The
scale height of the old light is one number, 300 pc, though its younger half lies lower.

## 19. Heights of the young disc, and stars one by one

**One warp and one corrugation.** `makers/galaxy/physics/stellar-layers.ts` gives the mid-planes and heights of the stars under 1 Gyr. The march, the light tables and the near stars read the same rule.
Stars under 100 Myr have the molecular layer's height and plane. Those of 100 Myr to 1 Gyr add the measured heating, 23.8 (t / 10 Gyr)^.445 km/s (Aumer & Binney 2009, table 6), in the same pull.
The two sech² heights near the Sun are 84 and 111 pc: measured, 100 pc for A dwarfs (Bovy 2017). At 6 kpc the young stars' half width at half density is 50 pc: Cepheids, 51 pc (Skowron+ 2019). Derived: heights at other radii. Assumed: the same heating at all radii.

**Young groups are nested** (`makers/galaxy/physics/young-stars.ts`). Births come in complexes of dN/dM ~ M^-2 up to 8e5 M_sun, each split in four again and again down to 1,500, with mass as size^1.5 (LMC, Miller+2022; M33 1.6-2.0, Bastian+2007). Parts differ in age by 20 Myr over .2 kpc (Efremov & Elmegreen 1998) and in speed as clouds do (Larson 1981); stars leave a group at 3 km/s [assumed]. A tenth are born in bound clusters. This took away the thin closed rings of equal round balls.
**Starlight near the Sun**, all but the thick disc: V .050 Lsun/pc³ against .054 ± 10 %, I .054 against .060, B .055 against .072 (Flynn+2006). B is 24 % low; not tuned.

**Near stars.** `makers/galaxy/subsystems/near-groups.ts` lists the points near the eye, `near-field.ts` those of them over 100 Myr.
- The limit is r = 12 for a pixel of 47.6″ (11 in a 40° view 1,890 pixels high, 131,072 stars at most) and follows the solid angle of a pixel and the faintest star the exposure can show. Where the view holds more than the list, the limit gives way, smoothly with place and pointing.
- Older stars come from cells fixed in space, one set for each magnitude from M_r = −6 to 8. Their density is the march's; their numbers are FSPS/MIST isochrones with a Kroupa mass function, baked in the file.
- The field gives up exactly the share the list was made with, by population and distance. A star fades in from the limit to twice the limit, and out over the last quarter of 2 kpc.
- Points carry the ages and metals of the light they replace: every band agrees within .6 % from .36 to 2.2 µm.

Not done: the thick disc, bulge and halo stay glow; past 2 kpc everything over 100 Myr does. Each star has its own colour: the mean g−r at its magnitude and age from the FSPS/MIST population tables [derived], drawn as one hot continuum with a colour depth, so giants come out redder than main-sequence stars of one age. What the points take from the glow is worked out for each band, not once in r: 1.000 ± .001 from .44 to 2.2 µm, +3.7 % at .36 µm. Star counts at the Sun are 0.7–.8 of the sky's at r = 7–10 [the sky's numbers are from memory].

## 20. Bands belong to a galaxy

A galaxy's redshift decides what a filter sees of it, so nothing a band needs is kept for the whole frame. Each galaxy (at most four a scene) has its own:
- band rows in its block of `vt_tables` (`engine/volume/layout.ts`, rows 169 on): opacity, albedo, asymmetry, dust emission, 21 cm light;
- band tables of stars, gas and dust in the cull (`band_lut`, [galaxy][filter layer]) and so its own population spectra;
- dust emission table (`dust-ir.wgsl`, [galaxy][block]) and starlight on dust, weighted with its own opacity.

The frame keeps the noise bounds, the step rule, and the least and greatest opacity of all galaxies: rays end by the least and step by the greatest.

**In the march** `m_enter` reads a galaxy's rows when a span opens in another galaxy: two table rows and two spectra. A sample reads nothing more than before. Light behind dust is dimmed by the transmittance carried band by band, never by a V depth times one opacity.
**Assumed:** galaxies whose dust shares a span lie together in space, so the first one's rows serve the span. Light that one galaxy throws on another's dust is taken at the thrower's own redshift.
**Dimming:** a galaxy at z in a scene at z0 is compiled at the luminosity distance (1 + z)²/(1 + z0)² times the scene's, which dims its surface by (1 + z)⁻³ per unit frequency at a given angular distance.

Not done: the points, the telescope's bright stars and the sky behind read one V depth a pixel and dim it with the first galaxy's opacity (`obs.k_ext_flags`). They need composition galaxy by galaxy (universe plan, U4).

**Redshift.** One rule at every redshift: the filter is shifted over the rest-frame spectra (.1 µm to 1 mm). The nine baked redshifts stopped at z = 4 and now serve only the frozen Python twin.
Against FSPS's own integrals at those redshifts the shift is within .3–1.6 % for 26 filters where the filter stays redward of 1000 Å (F657N 5.3 %: the spectra have a sample every 240 Å there and the filter is 120 Å wide; to do when the spectra are next rebuilt: finer samples where narrow filters lie; median under 1 %). Between them it follows the spectrum's breaks, which a straight line between z = 2 and 4 did not.
Blueward of 912 Å nothing is drawn; 912–1000 Å takes the spectrum's first sample.
Not drawn: the hydrogen between the galaxies, which takes most light blueward of 1216 Å beyond z = 5 or so; the heat the microwave background gives dust (35 K at z = 12, 2.7 K here).

## 21. The dust round the Sun, measured

The model's cold gas near the Sun was a smooth sheet 135 pc thick, so the plane had no Great Rift and no windows. The
mean column was right (.247 against .269 in tau_V); its place was not: toward b = 0 the first 420 pc held half the
measured depth.

- **Clouds.** 96 Gaussians fitted to the 3D dust map of Edenhofer+2024 (posterior mean, 69-422 pc, the part on disk),
  after taking out the named complexes and a smooth floor. `tools/milky-way/near-clouds.py` writes `near-clouds.json`.
  They join the named clouds' list; no second path. They belong to the Milky Way's entry, not to the law of galaxies.
- **What they replace.** Within 320 pc of the Sun all cold and molecular gas and .7 of the warm gas leave the map, fading back by
  430 pc (`measuredShare` in `local-ism.ts`, twin in `gas-maps.wgsl`). The .3 is the map's own floor: the 25th percentile of
  its cells is .26-.43 of the warm layer at every height. Above the map's reach the clouds carry the model's layer.
- **Check** (`near-clouds.test.ts`; the script's table against the map): depth to 420 pc at b = 0 .40, map .43, before
  .21. Along the plane it follows the map with r = .95; single sightlines are within a factor .6 to 2.2.
  Polar caps: south .0387 mag against Planck's .0394; north .0278 against .0403, where the map itself holds .021. Open: the north cap stays 31 % low.
- **From other stars** the generated clouds do as well: 30 places in three seeds have a spread of ln depth of .60-1.07 in
  the plane (map 1.04). Only the Sun's neighbourhood had been smoothed.

**Clouds are lit.** A named cloud only dimmed what lay behind it. It now scatters and glows as other dust does, and the near
clouds, nine tenths atomic, have their 21 cm line. A cloud's column counts only the part ahead of the camera, so
it thins out as the camera passes through.

**No comb.** Finer strands follow a shift taken from the coarser ones. The coarsest shift hardly varies across a cloud and drew all of it out
one way; it is left out inside clouds. Alignment of the strands (0 none, 1 all one way) .13-.25 before, .04-.11 after.

**Scattered light among clumps** (Monte Carlo, periodic kpc of disc, spread of ln density 1.3, face-on). The march sends starlight
through the mean dust and lets the clumps scatter it to the eye. Scattered share of the light, exact / this rule /
smooth disc: .240/.243/.265 at tau_V .5, .365/.370/.404 at 1, .471/.472/.568 at 2 (young stars); .224/.225/.242, .323/.323/.355,
.411/.412/.463 (old stars). Clumps do scatter less than a smooth disc, and the rule has it. Checked on this model disc only, not on a whole galaxy's picture.

### Shape of the bulge (2026-12-23)

The dark notch over the centre in every view from outside was our own height law: the layer was thin on the axis and three
times as thick half a kpc away, in every direction, so even a view along the bar showed a gap. Seen from the side, the
light beside the axis was 1.27 / 1.46 / 1.63 of that on it at z = .7 / 1 / 1.5 kpc. The dynamical model of the Milky Way's
bar (Portail+2017, in the closed form of Sormani+2022, arXiv:2204.13114, table 1) has 1.01 / 1.02 / 1.00: its X is a
flat top, not a gap. The boxy bulge is now that closed form (component 1) and the bar has the height of all its barred
stars. `bulge-shape.test.ts` compares both by running the shader's own code. Still open: bulge and bar together weigh
2.3e10 Msun, the published bar 1.8e10.

## Height of the diffuse ionised gas

Its light goes as the electrons' density squared. The height in use, 1 kpc, was the electrons' (Haffner+1999): the light of an
edge-on disc stood twice as thick as measured, and glowed violet far from the plane. Now .35 kpc (`gas.json`
digHeight), between the .30 kpc at 5.5 kpc and the .40 at 10 kpc of the Milky Way (Hill+2014, table 1; measured). One height for
every disc and radius is assumed. The disc's ionising light still spreads over 1 kpc sideways [assumed]. The total light is
unchanged.
