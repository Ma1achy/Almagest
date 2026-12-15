# Film transport

Run `node_modules/.bin/vite-node tools/film/generate-halation.ts` from photoreal
after changing a support, sensitivity curve, or coating. Optional arguments
are stock IDs. The checked-in tables keep path tracing off the interactive
thread. Each JSON stores the physical inputs, number of photons per cell,
wavelengths, and two arrays for f/1.8 and f/11. Each cell holds direct then
returned records in sensitivity order. The generator checks the energy
balance before packing. A base64 string contains little-endian pairs of
uint16 sample index and log mass. Code zero denotes zero mass.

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
  is modelled as an effective absorber crossed twice. The model does
  not simulate a particular pressure plate.
* The order follows Fujifilm 200 §13. US6589721B1 p. 5 describes
  15–18 µm colour coatings. Split B, filter, G, R in the ratio 5:1:5:6.
  Mono uses one record, including the 7.5 µm Rollei Infrared coating.
  Assume matched refractive indices, a uniform circular entrance pupil,
  reduced scattering in the filter (one tenth), and HG scattering in
  the gel. Unpublished unexposed peak densities are fixed assumptions
  of 0.8, 1 and 0.25 for B, G and R and 0.6 for mono. The yellow filter
  has peak OD 0.7 (US5719014 test coating) with an assumed Gaussian
  spectrum centred on 450 nm, standard deviation 42 nm.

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
fit. At the edges the field is extended by replication. The convolution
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
  --stocks cinestill --sources --no-charts --spd "$D/research/spd" \
  --scenes sodium_hps,traffic_red,traffic_green,bulb_tungsten,fluorescent,led_street_cool,led_street_warm,moon,neon_other,window_warm,tail_light,tail_light_filament,sodium_lps,traffic_amber,neon_red
python3 tools/film/fit-halation.py "$D/m800/real_q.json" "$OUT"
```

The score matches the original match.py selection by log clipped radius
and L* at 0.1 mm. For each type, average absolute error in median red
excess over seven radial bins from 0.125 through 0.55 mm. Add the distance
in the a*,b* plane divided by 100 using circular mean hue and median
chroma at each measured distance, weighted by crop count. Missing positive
excess has no defined hue. This avoids giving a near-neutral crop the
same hue penalty as a saturated red signal.

## Coating selection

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
The maximum is broad and sensitive to sampling noise. The middle candidate
is the only one within 25 µm of the target peak and costs 2.7% in joint
loss against the lowest-scoring candidate. Use this coating as an
unmeasured prior for other stocks, with their own spectral curves,
order, base and backing. This small sweep does not uniquely identify
physical scatter parameters.
