# Film transport

## MC3 evidence and decisions

The frozen control JSON and image lists live under
`refs/research/film-halation-claude-halo` on X10 Pro. The manifest is
`refs/film/halation/SOURCES.tsv`. The two reports are
`refs/research/film-halation-mechanisms{,-claude}.md`. Distances below
are film-plane radii. These ten decisions follow Claude §16 in order.

1. **Backing at exposure.** Use the recorded exposure condition. At
   0.1 / 0.2 / 0.4 / 0.8 mm, the supplied `halo.py` medians of R−G in
   code values are 4.7 / 0.8 / 2.8 / −11.5 with protection (n=5),
   39.4 / 45.6 / 33.9 / 10.2 stripped before exposure (14), and
   27.7 / 41.8 / 60.0 / 16.9 on 800T (22). Median reaches are 0,
   0.6 and 0.8 mm. Rerunning the same lists with Python 3.12 and Pillow
   10.2 detected 6 / 15 / 21 sources with those same median reaches.
   Even the measured core areas differ for some JPEGs. Preserve the
   frozen groups under `ref-135-*`. This is strong evidence for a rear
   contribution, with important confounding. The five protected captions
   include AHU (54996932469), 2254 intermediate (15225036269) and an
   unspecified removal time (52713041412). They are neither matched
   exposures nor five verified rem-jet specimens. See also Kodak's
   [AHU change notice](https://www.kodak.com/content/pdfs/motion/AHU-talking-points.pdf).
   The old `ref-vision3-remjet-removed` exactly matched the n=15 JSON
   in `tmp/film-stocks/halo-final`. Of 12 distinct files, six now map to
   the on group, two to 800T, four to neither and zero to the off group.
   Retire this mixed row instead of renaming it as a pure control.
2. **Multiple trapping.** [Kodak US5275929](https://patents.google.com/patent/US5275929A/en)
   and [Fuji US4956269](https://patents.google.com/patent/US4956269A/en)
   support front reflection. The walk already reflected at the front
   after rear re-entry. Count front encounters and second or later
   support trips separately, including front-only paths in direct dose.
   For black at f/2, 635 nm, in 25–150 µm the red deposit following a
   front hit is 0.02122 per incident unit, versus 0.01387 after a
   support visit and 0.000313 after multiple visits. These subsets
   overlap. At 695 nm beyond 600 µm, repeats supply 0.00968 of 0.01267
   returned. This supports far-red trapping and rules out treating all
   repeats as missing near-core energy. The near term includes
   subcritical Fresnel, plate and irradiation. No second copy is added.
3. **Gauge.** Local Kodak Portra 400/800 and Ektar 2016 data sheets
   specify 135 acetate at 0.13 mm (5 mil), current editions 0.10 mm
   ESTAR. Use 127 µm and n=1.485 for the legacy 135 proxy and clear
   800T. This is an estimate for 5219. The changeover date is unknown.
   `halation-support.tsv` tags all 688 filenames. TAC/PET suffixes are
   nominal µm. For Portra and Ektar, Flickr IDs from 53 billion upwards
   are assigned the later upload cohort as a rough prior. Both options
   are retained because posting date cannot date a negative. Labels
   outside the 135 subsets do not establish format. 2254 is a separate
   tentative PET120 case. The 2016 option for Gold and Portra 160 is
   an analogy to the documented family.
4. **PET.** [Zhang et al.](https://doi.org/10.1364/AO.383831) measured
   a different specimen. Sweep n=1.57, 1.60, 1.64 and 1.66 at 100 µm.
   The isotropic critical radii are 165.2, 160.1, 153.9 and 150.9 µm.
   For in-plane 1.64 or 1.66 and through-plane 1.49, solving the
   uniaxial index ellipsoid at the critical angle gives extraordinary
   radii 164.5 or 162.5 µm. These axes are estimates. In the 1.64 case
   the two Portra 800 red returns at 635 nm are 0.000213 and 0.000170.
   Keep the catalogue's 1.64 nominal endpoint for current stock.
   The sensitivity analysis omits polarisation-dependent walk-off.
5. **Developer spread.** Nowak, Optica Applicata 28(2) p.95 and
   Rajkowski & Nowak p.105 (1998, local papers) support 50–100 µm.
   At +8 EV the four coloured targets gave mean linear RGB errors
   0.232146 / 0.232140 / 0.232131 / 0.232103 / 0.232064 / 0.232008 /
   0.231953 at 0 / 10 / 25 / 40 / 50 / 75 / 100 µm. The change is
   too small to identify the range. Use 75 µm and weak signed inhibition
   from eight neighbouring developed densities. A flat field cancels.
6. **Green lamps.** The [5219 characteristic and sensitivity graphs](https://www.kodak.com/content/products-brochures/Film/VISION3_5219_7219_Technical-data.pdf)
   give log sensitivities 0.74 red and 2.48 green at 525 nm, a 1.8%
   ratio there and 0.89% against the green peak. Each record goes
   through its own measured toe and density range, with two speed
   handoffs per record in `develop`. Inverting the 257-point H&D
   table at Dmin+0.2 gives log10 lux-second thresholds of −2.617,
   −2.643, −2.635 respectively for R, G and B. A second hard threshold
   would double-count the measured toe. Elastic scatter changes the path
   distribution without changing wavelength. The ratio varies with
   radius, but does not guarantee a warm intermediate hue. With a
   150 µm disc at +13 EV, the measured 501 nm signal has a white core
   and sRGB (195,254,249) at 180 µm. The measured 520 nm pharmacy LED
   gives (214,253,226). At +16 EV a 540 nm, 20 nm FWHM test LED gives
   white, (246,253,170) at 300 µm and (219,248,97) at 480 µm. Yellow
   is possible. A convincing orange in the measured traffic signal
   remains unexplained. No arbitrary red sideband or red tint is added.
7. **Plate weight.** The old 4% plate already existed. The 4.6% estimate
   in the first report refers to normal-incidence flux reaching the rear,
   the other report's 3% compares diffuse plate and trapped flux. Neither
   is a universal fraction of developed red. At 635 nm in 25–150 µm the
   plate-tagged deposits are 0.00712 for black and 0.08647 for chrome.
   Beyond 600 µm they fall to 0.000317 and 0.00434. Specular escape
   can exceed the critical radius across a finite air gap.
8. **Anodising.** [Marshall et al., Figs. 2–3, 6–7](https://arxiv.org/pdf/1407.8265)
   give coupon proxies. Use 5% black, or 5% rising linearly above 680 nm
   to 35% at 780 nm for anodised (9.5% at 695 nm). Chrome at 60%
   with 90% specular share is an estimate. The last measured red knot
   is at 680 nm. Continue its log slope to 695 nm as an explicit
   sensitivity assumption in 800T transport only. No measured plate
   spectrum is claimed.
9. **Far tail.** Frozen 800T ΔY falls 3.35× from 0.4 to 0.8 mm, the
   older n=35 set 3.22×. R−G declines even when a glow persists.
   Use the same lens and scan estimates for 800T and protected 5219.
   A 150 µm tungsten disc at +10 EV gives ΔY 0.11361 / 0.00628
   at 0.3–0.4 / 0.6–0.8 mm from its centre. With lens glare these
   become 0.54633 / 0.05892 and with scanner flare 0.54303 / 0.05873.
   The scan mixes transmitted light before noise and inversion and
   can reduce contrast. The lens carries most of the extra light.
   The edge-referenced WebGPU results are separate.
10. **Irradiation.** At the approximate 5219 MTF50 of 55 / 50 / 40
    cycles/mm a pure exponential line spread has k=1/(2πf) of
    2.9 / 3.2 / 4.0 µm. This is an effective scale. DIR enhancement,
    a ballistic component and low-frequency normalisation prevent
    interpreting it as a strict optical upper bound. Retain grain
    scattering and the existing lens/MTF core. Their overlap is a
    systematic uncertainty. The protected processed MTF cannot fix
    the unbacked tail.

## Reproduction and runtime

Set `FilmFrame.halation.plate` to `black` (default), `anodised` or
`chrome` on the detailed 800T stack. Set `supportEra` to `2016` on
Portra, Ektar or Gold to use legacy tables. The default is current.
The cache key includes the variant. The ordinary viewer uses its
default plate. Instant media bypass the transport and scanner flare.

Generate variants by table ID, including `cinestill-anodised`,
`cinestill-chrome` and `portra_800-2016`, or omit IDs for all.
Regenerate the 3200 K cache separately with `--reference`.
Run `vite-node tools/film/halation-audit.ts` for interface, plate and
finite-source diagnostics. In 635 nm return alone the 24 µm diameter
disc has a peak at 264 µm and the 150 µm disc at 282 µm. The
300 and 600 µm discs have no
secondary maximum beyond 200 µm. Convolving the source area supplies
the transition continuously. A fixed diameter switch would be wrong.

Use the centre audit below with final argument `stages` or `sweep`
for the optical or chemical diagnostics. The absorption pilot used
5000 photons per band, f/2, one point each from red traffic, green
traffic, sodium and pink neon (unique indices 1, 9, 12, 37). The
clipped masks proxy the silhouettes. Average absolute linear RGB
errors over the first twelve centre bins at +6, +8 and +10 EV.
The pilot held MC2 adjacency and scan fixed, with the new lens wing,
TAC and black plate. Peak OD triples are red, green, blue. Of 14
candidates, (1,1,1) gave 0.21843, (1,0.6,1) 0.22183,
(1,1,0.6) 0.21866, (1.4,1,1) 0.21453, (1.4,1.4,0.6) 0.21349.
The last candidate wins on these targets alone but misses the red
fringe in the tungsten control. The HEAD disc run also overturned the
old low-G/R diagnosis. At 0.2 and 0.4 mm HEAD measures 0.90 and 0.97.

For the joint fit run `transport-audit.ts` with `MC_FNUMBER=4`,
`MC_SAMPLES=8000`, and e.g. `MC_FIT='{"peakOD":[0.25,0.6,1.4]}'`.
Pass that JSON to `centre-audit.py` with final argument `colours`
and then `discs`. The latter is a noiseless radial-section proxy for
the ten clipped tungsten targets (+7, +10, +13 EV), before scanner
flare. Compare the first ten ΔY bins to the historical 35-source
800T sample and add 0.15 times mean absolute G/R error at 0.1, 0.2,
0.4 mm. Add the coloured score with unit weight. Keep the lens and
scan parameters fixed between coating candidates.

| RGB peak OD | Colour error | Disc error | Sum |
|---|---:|---:|---:|
| 1.40, 1.40, 0.60 | .2158 | .2915 | .5073 |
| 1, 1, 1 | .2204 | .2907 | .5111 |
| .60, 1, 1 | .2285 | .2463 | .4748 |
| .40, 1.40, 1.40 | .2341 | .2322 | .4663 |
| .40, 1, 1 | .2361 | .2229 | .4590 |
| .25, 1.40, 1.40 | .2413 | .2295 | .4708 |
| .25, 1, 1 | .2432 | .2102 | .4534 |
| .25, .80, 1 | .2446 | .1939 | .4385 |
| .25, .60, 1.40 | .2473 | .1745 | .4218 |
| .15, .80, 1.40 | .2498 | .1927 | .4425 |

Use (.25, .60, 1.40). The coloured loss worsens relative to the pilot.
Blue is weakly constrained. The chosen triple is an effective fit
to these brackets and weights, with substantial exposure uncertainty.
Fresh-layer absorption is unpublished.

Use the same f/4 input with the final argument `glare` to check
sensitivity to the lens wing alone. The 20 cases use a 2.5 mm outer
scale, inner scales 0.1–1.5 mm and glare shares 5–15%. At 5%, increasing
the inner scale from 0.1 to 1 mm reduces the proxy's 0.4/0.8 ratio
from 9.16 to 6.65 but lowers ΔY at 50 µm from .355 to .243. The
shallowest ratio (4.50 at 15%, 1 mm) still leaves only .266 there.
At 15%, 0.1 mm the proxy loss improves to .1184 but G/R overshoots
at all three radii (.78/.75/.58). There is no lens measurement here
to justify tripling the diffuse fraction. Keep the 5% estimate with
0.1 and 1.8 mm scales and report the remaining bias separately.

Run `node_modules/.bin/vite-node tools/film/generate-halation.ts` from photoreal
after changing a support, sensitivity curve, or coating. Optional arguments
are stock IDs. The checked-in tables keep path tracing off the interactive
thread. Each JSON stores the physical inputs, number of photons per cell,
wavelengths, and two aperture samples per field position. Each cell holds direct then
returned records in sensitivity order. The generator checks the energy
balance before packing. Each base64 string stores little-endian uint16 words. The high nibble
counts skipped bins, the other 12 bits encode the change in log mass
biased by 2048. A high nibble of 15 means the low bits are an absolute
index followed by an absolute mass word. Zero mass has code zero.
The decoder starts at index −1 with mass code zero. The conversion of
the previous tables preserved all 989,041 knots exactly.

## Stack assumptions

* The nominal 135 acetate support is 5 mil (127 µm) for the Vision3 family.
  Its gauge is estimated. The CineStill FAQ establishes the absence of
  rem-jet. Use n = 1.485 for MC3 acetate and 1.48 for legacy tables (Tap Plastics, Tech Data – Acetate,
  p. 1) and 1.64 for PET (Filmetrics ESTAR, 632.8 nm, isotropic approximation).
  Gauge follows the catalogue era, including 0.10 mm PET for current Portra,
  Ektar and Gold. Kodak F-13 p. 1 gives HIE 4 mil ESTAR.
* Harman's data sheets give 125 µm acetate. RED enters the clear base
  before the red record, reflects at the overcoat and can traverse the
  base again in the opposite direction. Its clear support and HIE use
  zero OD. The Phoenix values 0.07 and 0.02 (II and Switch Azure) retain
  the existing estimates. Neither the absolute densities nor their ordering
  are established by the manufacturer.
* All backing OD values are single-pass estimates. Kodak H-845 p. 32
  and P-255 p. 9 motivate 0.25 for grey bases and 0.1 for ESTAR-AH.
  US5747232A gives a carbon backing example at 1.2. A generic absorber
  of 1.0 is the midpoint of the 0.5–1.5 proxy range in US4770984A.
  Neither patent specifies the corresponding production stocks. Rem-jet
  is modelled as an effective absorber crossed twice. Only the 800T model below includes a pressure plate.
* The order follows Fujifilm 200 §13. US6589721B1 p. 5 describes
  15–18 µm colour coatings. Split B, filter, G, R in the ratio 5:1:5:6.
  Mono uses one record, including the 7.5 µm Rollei Infrared coating.
  Assume matched refractive indices, a uniform circular entrance pupil,
  reduced scattering in the filter (one tenth), and HG scattering in
  the gel. Unpublished unexposed peak densities are fixed assumptions
  of 0.8, 1 and 0.25 for B, G and R and 0.6 for mono. The yellow filter
  has peak OD 0.7 (US5719014 test coating) with an assumed Gaussian
  spectrum centred on 450 nm, standard deviation 42 nm.

## 800T coating and gate

For 800T, use the denser [Kodak 5219 technical data, March 2022, p. 4](https://www.kodak.com/content/products-brochures/motion-picture/KODAK-VISION3-5219-7219-technical-information.pdf)
transcription already in the catalogue. Weight the 24 transport bands
with 1 nm quadrature for explicit sources. The main renderer retains
its original flat-field calibration.
Both show weak red response from 510 nm. Neither gives unexposed
absorption coefficients. Relative speed is a proxy for the spectral
shape of absorption and includes some filtering by the upper layers.

These are modelling assumptions specific to this clear-base proxy.

* Split each record into three grain populations, coarsest nearest the
  lens. From front to back the thicknesses are 4.5 µm blue, 1 µm yellow,
  4.5 µm green, 1 µm clear interlayer and 6 µm red. Divide each fitted record OD equally among its populations.
* Use radii 0.55, 0.32 and 0.18 µm. With size parameter x = 2πnr/λ,
  approximate the scattering rate by 0.12/(1+(3/x)⁴) per µm and HG
  anisotropy by ±x/(1+x). The reverse lobe weight is the estimated
  normal-incidence AgX/gel Fresnel contrast ((2.2−1.5)/(2.2+1.5))².
  This is a prior for the two directions seen in Müssig (2000),
  figs. 4–6. It is not an angular measurement of 800T. The passive layers use 0.012 per µm and g =
  0.72. These approximate a forward-scattering population, without
  solving for tabular grain shapes or their individual speeds.
* Keep the 127 µm support. Assume single-pass bulk OD 0.005 and
  scattering optical depth 0.003 with isotropic volume scatter. Rays
  escaping through the rear surface cross a 25 µm air gap to a dark
  pressure plate. For black assume 5% reflection, one quarter specular and the
  remainder Lambertian. Sample repeated Fresnel reflections in the gap.
  This supplies return inside the critical angle without modifying the
  radial histogram after tracing. No gate parameters were measured on
  the cameras that produced the scans.

Trace on axis and at chief slope 0.45. The shader interpolates the
azimuthal mean in squared image height. A radial kernel cannot reproduce
a displaced asymmetric reflection. Each angle has both apertures, f/1.4 and f/8 (other stock tables retain f/1.8 and f/11). Each
band holds direct RGB then returned RGB for fast, mid and slow in turn.
Run the generator again with `--reference` after regenerating cinestill
to cache the 3200 K projection. This avoids expanding the full spectral
table on ordinary frames.

FilmPass convolves the three speed populations separately. Two soft
transitions at thirds of the record density range split the slope of
the H&D curve among them. These estimated curves sum back to the measured
characteristic at equal dose. The fast plane supplies DIR and the red
return diagnostic. The adjacency term estimates a local inhibitor gradient
from eight neighbours over 75 µm with a 4% gain weighted by return fraction.
Grain is sampled once after combining density. These values and the
sub-layer geometry are hypotheses, not published 5219 measurements.

## From photons to pixels

An exponential flight competes with each layer boundary. Beer absorption
splits the weight, with deposited depth sampled from a truncated exponential.
Follow internal reflections on both sides. Exit, passive absorption and
residual weight are separate from photosensitive deposits. The final 3 mm
cell includes overflow. A mass-preserving triangular density estimate
smooths sampling noise in the tail. The radial profile is a probability
mass per cell. Divide by cell area before locating irradiance peaks.

The tabulated flat sensitivity already includes returned light. At each
wavelength condition the MC distribution on absorption in each record,
then integrate against measured layer response and source Fν. The bench
uses the actual three or fewer independent spectra per scene. The renderer
uses a reference continuum within each record and a fourth coefficient for
the red nebular fraction already available in the gas raster. It treats
that fraction as redshifted H-alpha. This is approximate for line blends,
unresolved continuum colours and the legacy gas-disabled renderer.

The GPU interpolates in pupil diameter between the two traced apertures.
It applies a dyadic box pyramid, translated separable tent functions and
bilinear synthesis. The CPU integrates azimuth into the tents and stores
one octant with eightfold multiplicity. Scales crossfade without a cutoff
in the film profile. This multiscale approximation uses no Gaussian
fit. At the edges 800T mirrors the field for convolution and synthesis.
Other stocks retain replication. The convolution
runs on projected exposure before field-dependent lens blur, H&D and grain.
This commutes exactly with spatially invariant blur and approximately
with the field-dependent terms. The integrated King lens wing bypasses
secondary scattering. The paired control uses 5% with soft limits
100 and 1800 µm, other tables keep 2% at 60 and 960 µm. The scanner
adds a separate 0.3% estimated Gaussian share at σ=450 µm via
16 stratified samples in transmission space for the paired negatives.
Optical print and instant stock skip it. Density alpha reports the pre-lens red return alone.

## Comparing with scans

Use the local `film-halation` research folder as D and a temporary output
directory as OUT. The external CSV library includes CIE A, FL11,
LICA-UCM lamps, and solar irradiance times lunar albedo. The tail LED
is the library's synthetic AlInGaP spectrum. No CSVs are redistributed.

```sh
zsh "$LAB/tmp/gpulock.sh" perl -e 'alarm shift; exec @ARGV' 420 node tools/film/bench.mjs "$OUT" \
  --stocks cinestill --stops -6,-3,0,3,6 --sources --no-charts --spd "$D/research/spd" \
  --scenes sodium_hps,traffic_red,traffic_green,bulb_tungsten,fluorescent,led_street_cool,led_street_warm,moon,neon_other,window_warm,tail_light,tail_light_filament,screen_sign
python3 tools/film/fit-halation.py "$D/m800/real_q.json" "$OUT"
```

The source sweep now uses common EV steps with no class offsets, f/2 at night, and a scalable lunar disc. Use `--timing` for device-ready setup plus first completed frame.

The score matches the original match.py selection by log clipped radius
and L* at 0.1 mm. For each type, average absolute error in median red
excess over seven radial bins from 0.125 through 0.55 mm. Add the distance
in the a*,b* plane divided by 100 using circular mean hue and median
chroma at each measured distance, weighted by crop count. Missing positive
excess has no defined hue. This avoids giving a near-neutral crop the
same hue penalty as a saturated red signal.

## Centre-referenced control for 800T

The December labels include repeat filenames with underscores instead of
hyphens. Keep the original file order for the individual comparisons.
Use distinct directories for different exposures. From photoreal with
ROOT set to the external film-halation data directory, SCANS to the
cinestill-800t folder and OUT to an empty scratch directory, run

```sh
node_modules/.bin/vite-node tools/film/transport-audit.ts > "$OUT/paths.json"
for ev in 3 8 bracket; do
  python3 tools/film/centre-audit.py "$OUT/paths.json" "$ROOT/m800/real_q.json" \
    "$SCANS" "$ROOT/research/spd" "$OUT/$ev" "$ev"
done
python3 tools/film/centre-report.py "$ROOT/m800/real_q.json" "$OUT/8" \
  "$OUT/bracket" "$OUT/pairs" > "$OUT/bright.md"
```

Omit the final EV argument to score the common +2 through +9 bracket
on the three points in flickr-55636574371. Regenerate the raw paths
with MC_FIT overrides for thickness (um) or reverse probability (back).
At +3 the 15, 17 and 19.4 µm two-lobe models scored 0.06616, 0.06576
and 0.06584. The one-lobe control at 17 scored 0.06573. Keep the 17 µm
two-lobe hypothesis with no peak constraint. Neither thickness nor the
reverse fraction is well identified by a single clipped frame.

The CPU audit integrates the full lens wing before transport. It tags all
plate visits in the same random walk and conditions each component on the
same total absorption. No exposure adjustment follows ablation. The
direct, rear and plate stages use a common simple positive after H&D.
Chemistry adds interimage and adjacency. The scan uses the film parameter
table, then the grain run includes both grain and scanner noise. Compression
is a parallel scan with flat-equivalent continuum kernels. These controls
omit off-axis optics, blade diffraction and GPU sampling approximations.
The script uses clipped support as an upper-bound proxy for source area.
No gauge or HDR reconstruction is implied.

### MC3 measurements

Run `halation-controls.py` with the manifest directory, frozen control
directory and a directory of `<stock>-m.json` outputs from `halo.py`.
The four 1088-pixel bench targets use a **13.056 mm** image width.
For the label table pass `halation-report.py` the real_q.json file,
scan directory, two scored directories and an output directory.
The 53 rows include one screen sign (CIE LED B5 proxy) omitted from
MC2 and five duplicate labels. The report collapses aliases and keeps
individual source classes separate. Film and scan settings in the
bench are unchanged across lamps. The comparison is conditional on
clipped core radius and surrounding brightness.

## Historical coating sweep for the other stocks

The three candidates below were compared with the previous lens-wing
approximation held fixed, before replacing the optical discs with the
smooth King wing. The source bench used the same grain seed 714, 12 µm
pitch, 1 nm measured spectra and existing radiance offsets. Use
`--scales .5,1 --stops -3,0,3` and scenes sodium_hps, traffic_red,
traffic_green, bulb_tungsten, fluorescent, led_street_cool and neon_other.
There were 49 labelled entries across these seven types, including repeat
crops. The loss is for the joint sweep, not a separate per-channel fit.
Use MC_FIT as JSON with keys um, scatter and g to reproduce a candidate.
MC_SAMPLES sets the number of paths per responsive wavelength and aperture.

| Dry thickness µm | Scatter µm⁻¹ | HG g | Fit paths | Crop loss | Half-rise µm | Peak µm |
|---:|---:|---:|---:|---:|---:|---:|
| 15 | 0.075 | 0.80 | 30000 | 0.3345 | 234 | 278 |
| 17 | 0.120 | 0.72 | 100000 | 0.3435 | 234 | 256 |
| 21 | 0.160 | 0.65 | 30000 | 0.3490 | 234 | 266 |

The last two columns use 100000 paths per cell at f/1.8, with the
stock reference spectrum. They describe the off-axis red return in the
neighbourhood of the TIR transition. The geometric critical radius for
127 µm acetate is 232.8 µm. The return reaches half-height there and
continues rising due to the finite depth of scattering and reabsorption.
The maximum is broad and sensitive to sampling noise. The original peak-based selection is superseded for 800T.
Other stocks retain the historical prior, their own spectral curves,
order, base and backing. This small sweep does not uniquely identify
physical scatter parameters.
