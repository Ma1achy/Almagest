# Film transport

Run `node_modules/.bin/vite-node tools/film/generate-halation.ts` from photoreal
after changing a support, sensitivity curve, or coating. Optional arguments
are stock IDs. The checked-in tables keep path tracing off the interactive
thread. Each JSON stores the physical inputs, number of photons per cell,
wavelengths, and two arrays for f/1.8 and f/11. Each cell holds direct then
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
  rem-jet. Use n = 1.48 for acetate (Tap Plastics, Tech Data – Acetate,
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
  4.5 µm green, 1 µm clear interlayer and 6 µm red. Use equal peak OD
  of one per record, divided equally between its populations.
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
  pressure plate. Assume 4% reflection, one quarter specular and the
  remainder Lambertian. Sample repeated Fresnel reflections in the gap.
  This supplies return inside the critical angle without modifying the
  radial histogram after tracing. No gate parameters were measured on
  the cameras that produced the scans.

Trace on axis and at chief slope 0.45. The shader interpolates the
azimuthal mean in squared image height. A radial kernel cannot reproduce
a displaced asymmetric reflection. Each angle has both apertures, each
band holds direct RGB then returned RGB for fast, mid and slow in turn.
Run the generator again with `--reference` after regenerating cinestill
to cache the 3200 K projection. This avoids expanding the full spectral
table on ordinary frames.

FilmPass convolves the three speed populations separately. Two soft
transitions at thirds of the record density range split the slope of
the H&D curve among them. These estimated curves sum back to the measured
characteristic at equal dose. The fast plane supplies DIR and the red
return diagnostic. The adjacency term estimates a local inhibitor gradient
from four neighbours over 20 µm with a 4% gain weighted by return fraction.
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
with the field-dependent terms. The separate 2% King lens wing bypasses
secondary scattering. Density alpha reports the pre-lens red return alone.

## Comparing with scans

Use the local `film-halation` research folder as D and a temporary output
directory as OUT. The external CSV library includes CIE A, FL11,
LICA-UCM lamps, and solar irradiance times lunar albedo. The tail LED
is the library's synthetic AlInGaP spectrum. No CSVs are redistributed.

```sh
zsh "$LAB/tmp/gpulock.sh" node tools/film/bench.mjs "$OUT" \
  --stocks cinestill --stops -12,-9,-6,-3,0,3,6 --sources --no-charts --spd "$D/research/spd" \
  --scenes sodium_hps,traffic_red,traffic_green,bulb_tungsten,fluorescent,led_street_cool,led_street_warm,moon,neon_other,window_warm,tail_light,tail_light_filament,sodium_lps,traffic_amber,neon_red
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
