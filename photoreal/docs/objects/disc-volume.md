# The disc as a marched body: design

> **Round 4 (branch `cloud/disc-volume-4`).** The hero is now thin, glowing gas, not a thick surface. Sections 0a to 0f are the present state; sections 1 to 7 describe the
> machinery, which is still used, and the old hero, which the owner rejected (kept as `OLD` in `shots.py`). Where they differ, 0a to 0f win.

## 0a. How the good ones are drawn: comparison

**What could be read.** arXiv, NASA's and Bruneton's own pages were closed to this session's network, so nothing below is READ. ABSTRACT means an abstract or search extract of
the source itself; SECONDHAND means someone's description of it; BRIEF means a finding handed over with the job; PRIOR is memory. No page was opened in full. This part of the job is **not done**
as asked, and should be repeated where arxiv.org, svs.gsfc.nasa.gov and ebruneton.github.io can be reached.

| Source | Gas | Temperature and colour | Structure | Glow | What we take | Label |
|---|---|---|---|---|---|---|
| James, von Tunzelmann, Franklin, Thorne 2015 (1502.03808), appendix | volume made in Houdini, about 17 million voxels, each an optical density and a colour; the beam is dimmed by the depth it crosses; two nearest mip sizes read by beam width | set by artists; shifts handled in the code and shown apart. The film's version left them out (PRIOR) | painted and simulated detail | lens flare simulated; measured from a real lens (BRIEF) | density and depth, not a surface; filter by beam width | ABSTRACT, SECONDHAND |
| NASA, Schnittman 2019 | thin, seen through near the edges | hot centre, orange to red outwards (PRIOR) | bright knots, sheared into light and dark lanes by faster inner gas; they form and fade | little | lanes from shear, one-sided brightness, several photon rings | ABSTRACT |
| NASA, Schnittman and Powell 2024 | a flat, glowing cloud, still hole of 4.3 million suns; about 10 TB, 5 days on 0.3% of 129,000 processors | as above | as above | as above | - | ABSTRACT |
| Bruneton 2020 (2010.08735) | a sheet with opacity, built from many procedural particles on near-circular orbits | black-body table read by temperature; shift by T times the shift | particles, plus noise | bloom | shift through temperature, which we already do exactly; curved beams from tables, constant time a pixel | ABSTRACT |
| Real-time discs on the web (three.js, Unity, WebGPU, Rust) | either a sheet crossed by the ray, or fixed steps with Beer's law | black body with shift | fbm noise turned by the orbital rate | mip bloom, then ACES | emission times density times noise; bloom before the curve. One author had to stop bloom filling the hole | SECONDHAND |
| Blender and Houdini artists | volume scatter, emission and absorption | hand-set ramp | simulated particles or noise | node glow | critique met twice: too even; wants finer and finer rings towards the centre | SECONDHAND |
| Dexter and Agol 2011 (1012.3169) | thin, opaque | spread of 0.35 to 0.50 dex in T, in 100 to 1000 zones per factor 2 in radius, to fit quasar sizes | independent zones | - | upper end only. A later study (1503.00001) finds that this model cannot give the tight link between bands. We use 0.02 in ln T: the gas amount varies instead | ABSTRACT |
| Jiang, Blaes, Stone, Davis 2019 (1904.01674) | at 7 and 20% of Eddington: held up by magnetic pressure, much thicker and with much less gas than the standard disc; more gas at a higher rate | hot thin gas above, more of it at the lower rate; over half the inflow runs through it there | - | - | licence for low column and for glowing gas over the surface | ABSTRACT |
| Magnetically raised and puffy discs (Mishra et al. 2019; Lancova et al. 2019) | dense body of H/r about 0.1, light leaving at height about r | - | inflow in the surface layers | - | thin body, tall skin | ABSTRACT |
| Yuan and Narayan 2014 (1401.0586) | hot flow, clear, geometrically thick; cut-off cool disc outside it | electrons far hotter than any black body | - | - | why our `thin` state is **not** called a hot flow, see 0c | ABSTRACT |

**The rule they share:** the eye reads hot gas from three things: light through gaps and over edges (depth near 1), a run of colour with radius that no lane breaks, and light that
spills in the lens before the film clips it.

## 0b. What was wrong, and the cure

| Fault seen | Cause (tested) | Cure |
|---|---|---|
| Black lines | temperature noise on the steep side of the spectrum | spread of ln T .5 to .02; noise moves gas, not heat |
| No translucency | depth 700 | depth to the middle 0.4 |
| Not hot | light spread 1%, hue-keeping curve | 8% glare on linear light; each dye layer has its own curve, so rising light runs red, orange, gold, white; exposure puts the 99th percentile 8 times over white |
| Beige | gas at 3000 to 7000 K is pale whatever the film does | lower rate: 1600 K outside to 3900 K inside before the thin-gas and lump corrections, which add up to about 40%; `deep` 1.6 for warm colours only (a choice) |
| Clean-cut holes | wide log-normal lows | 6% of the gas is spread evenly (`floor`), long thin tail |
| Too little streak in the low view | patterns differed from height to height and averaged out | patterns twice as tall as wide; longer born shear (`born` 7), flatter spectrum (`slope` .15) |
| Picket fence at the ends of the low view | patterns too tall (8 and more) | `tall` 2 |

## 0c. Three states, one model

`shots.STATES`. Same code; only the record differs.

| | `thin` (hero) | `opaque` | `thick` |
|---|---|---|---|
| Physics | a drained disc: little gas left, so it is seen through | the standard thin disc (Shakura and Sunyaev 1973; Page and Thorne) with a skin and glowing gas above | near the Eddington limit, held up by its own light |
| Mass, rate (Eddington = 1) | 4.5e10 suns, 1e-4 | 4.5e10, 6e-4 | 9e10, 0.7 |
| Depth to the middle | 0.4 | 1500 | 300 |
| Height over radius | .035 | .03 | .24 |
| Physical | heat by radius, shift, depth, dimming, light out = heat in, orbits, fall inside the last orbit | the same, and the surface law with depth | the same; height from (3/2) rate/efficiency, close to simulations |
| Choice | the depth itself; rim at 26 GM/c^2; contrast of the lanes; black-body light from thin gas | amount of gas above the surface; rim | spread of ln T .16; rim at 34 GM/c^2; white point 14,000 K. The flow's own loss of heat into the hole is not in it |

**The law used for `thin`: a black body for each piece of gas, made hotter until the heat gets out.** This is a drained disc, whose ions and electrons share one temperature. It is not a hot
two-temperature flow: that shines by synchrotron and scattered light, has no colour by temperature, and is mostly seen in radio and X-rays. Real gas this thin and cool would also have an
opacity that changes with colour. Not modelled.

**A quasar-sized disc gives no thermal X-rays.** The X-ray pictures show the same three states round a hole of 10 suns, whose gas is about 260 times hotter or more at the same rate, with
photon energies divided by 1000. The rates there are .022, .13 and .7.

## 0d. The light law

Two-sided grey layer (Hubeny 1990), with t the depth from the nearer face and t0 the depth to the middle:

    b(t) = ((1-u) + u t (1 - t/2t0)) / (1-u/2)        F = (1-u/3)/(1-u/2)
    source = B(T_eff) x (b + F/(4 t0)) / N(t0, u)
    N = [ ((1-u) Q0 + u Q1)/(1-u/3) + Q0/(4 t0) ]      Q0, Q1: light leaving one face, over all angles, for sources 1 and t (1 - t/2t0)

It is put in as temperature, not as brightness, so colour follows. **N is new.** Without it the formula alone gives 0.87 to 1.18 of the heat between depths 0.03 and 30 (computed for u from 0 to .6). With it a flat layer returns
its heat by construction. The other error, 8% too bright at depth 1.7, came from the quick formula for the depth above a place; `column()` is now the exact integral.

| Check (`tests/test_disc.py`, class `Law`) | Result |
|---|---|
| Real march, all angles, no shift, depth 0.17 / 1.7 / 100 | 1.013 / 1.005 / 1.003 of the heat |
| Layer sum, six depths, three darkening laws, two skins | within 1.2% |

Lumps need two more corrections. The two noise fields are not independent, so taking off half the variance lost gas: `mass_norm` measures what to take off. And lumps hide part of their own light: `settle` measures
that ring by ring (the hero lets out 0.44 to 0.53) and raises the temperature to match. The heat pattern's norm is `heat_norm`, ported from `backup/disc-volume`. Gas falling inside the last stable orbit makes no
heat; it loses the thin-gas excess over a tenth of that radius (a choice).

Code: `photoreal/tools/objects/disc-volume/`. Research behind it: `disc-rendering-review.md`. Labels: READ, ABSTRACT, SECONDHAND, DERIVED, PRIOR.
Everything below is a CPU reference in Python. Nothing here runs in the renderer yet. Costs are counts, not timings, unless they say measured.

## 0e. The thin orange disc: a chosen temperature and a chosen look

**Colour.** Every bit of gas is a black body at its own temperature. The shift g (orbit and gravity together) moves it to a black body at g T. The screen keeps
the hue of that light, and its chroma too until the brightest channel passes screen white (`develop.py`, `true`; the roll to white ends 12 times higher, a choice).
Checked at ten places on one picture: the light agrees with a black body at g T to .002 in Oklab chroma, and the screen keeps its hue within 1 degree.

**Temperature is chosen, not typical.** It follows from mass, feeding rate, spin and radius (Page and Thorne), plus .02 of extra efficiency from a stressed inner
edge. This disc has 4.5e10 solar masses, near the top of what is known, and is fed at 1e-4 of the Eddington rate (about .18 solar masses a year), so
that the gas is cool enough to be orange. Its surface peaks at 2700 K without the extra stress and 4070 K with it; the clear gas near the inner edge reaches about
10,000 K, because thin gas radiates badly. At so low a rate a real flow may well be hot and thick and not a thin disc.

| Hole, no spin | Rate over Eddington | Peak without, with the extra stress | By eye |
|---|---|---|---|
| 4.5e10 solar masses | 1e-4 | 2700 K, 4070 K | orange |
| 1e8 | .1 | 70,000 K, 105,000 K | pale blue-white |
| 10 | .1 | 3.9, 5.9 million K | pale blue-white |

**The torn gas is a chosen look.** The spread of ln density is set at 1.75 and 1.55; measured, density varies by 2.2 to 3.5 rms over the mean.
- Whole-disc turbulence near the mid-plane varies by .10 to .27 rms (Nelson and Gressel 2010, READ).
- Magnetically held upper layers vary by 1 to 4 rms, 2.5 in the published figure (Hirose, Krolik and Stone 2006, READ), and by about ten times each way at the
  photosphere (Blaes, Hirose and Krolik 2007, READ).

So the gas is torn like the magnetically held upper layers of published discs. Nearest published match for the feeding rate: radiatively cooled, magnetically
arrested discs near 1e-4 Eddington, thinner and more filamentary once cooling matters (ApJ, doi 10.3847/1538-4357/aebb1b; known from a page summary only, and
for a hole of 4e6 solar masses).

**Why the far side is ringed.** Seen from 5 degrees above the plane, a pixel at the top of the arc covers 31 times more radius than orbit (24 to 29 times to its
sides, 28 to 41 in the lower arc). Strands of any published shape look like rings there. At 60 degrees from face-on the same factor is 2.

**The dark strip in front.** It is the cool, dim gas of the near rim, seen almost edge-on, hiding the light behind it. With the gas beyond 22 GM/c^2 made
transparent the strip goes. It is not caused by the rim sinking.

**Tried and left out (all judged beside the agreed picture).**
- Finer strands inside the big arms (`slope` .1 or 0, `ease` .1 or .05): hardly visible, since at this distance the finest strands are near the size of a pixel. Worth another try close to the gas.
- A soft outer edge (`rout` 38, `spread` 17 or 21, `sink` 1e9): the outer half goes dark and the sweeping arms are lost. Heat has to fall with the column there, or the thin rim glows grey; the code does that.

## 1. What it is

One function gives the density of the gas at a place and time. One loop walks the bent ray through it, front to back. One source law gives the
light. The same code, with other numbers, draws a disc round a 6.6e10 solar mass hole and one 1.3e5 GM/c^2 wide fed by a companion star.

| Piece | File | What it does |
|---|---|---|
| Motion and shift | `gas.py` | four-velocity (circular; free fall inside the last stable orbit), photon, g, clock rate. The only place that knows the spacetime |
| Pattern | `swirl.py` | sheared noise that lives and dies |
| Record | `model.py` | mass, rate, spin, size and feed to small tables by radius; colour table; light of the centre |
| March | `march.py` | density, baked light grid, shadow, the loop, straight legs far out |
| Feed | `feed.py` | companion star, stream, bulge, spray, spiral shocks, wind, debris of a torn star |
| Picture | `develop.py`, `sky.py` | glare, exposure, curve; lensed point stars |

## 2. Light

- **Shift.** Each sample has its own g from its own gas velocity. The colour table is a blackbody seen by three channels, read at gfT, because g^3 B(e/g, T) = B(e, gT). No colour is ever multiplied by a power of g.
- **Depth sets the source.** A surface that sends out w B(fT)(1-u+u mu)/(1-u/2) is the same as a body with source S = w B(fT)((1-u) + u tau)/(1-u/2), tau being the vertical depth above the point (DERIVED). A smooth disc returns the tested flat-disc light; lumps and gaps show what their own depth allows.
- **Centre lights the disc.** A table holds the mean light of the inner disc as seen from above the outer disc along bent rays. It is cut by a shadow found from four places on the centre, so shadows have soft edges. With mu0 the slant and tau the depth, the mean light in a grey body is F0/4pi [2 mu0 + 3 mu0^2 (1 - exp(-tau/mu0)) + exp(-tau/mu0)] (DERIVED, two-stream). Free electrons scatter 45% (PRIOR); below about 7000 K hydrogen takes them back and the gas only absorbs, so the outer disc glows in its own colour instead of turning grey.
- **Unresolved detail keeps its light.** Hot spots smaller than a pixel are averaged with the local slope of brightness against temperature. Without this the disc got 22% fainter when the pixel doubled; now 3%.
- **Time.** Every sample is taken at its own earlier time. Clock rate against flat path length is smooth, so pieces of ray can be long: 8 knots a ray give the clock to about 1 GM/c^3 (median 0.5) and radius to 3e-4.

**One side brighter: checked on one line through the hole** (`sided.py`: smooth flat disc, 74 deg from face-on, all light, no noise):

| r, GM/c^2 | g left, right | Left over right, rendered | g^4 ratio | Eye light |
|---|---|---|---|---|
| 6 | 1.283, 0.509 | 40.18 | 40.07 | 32.0 |
| 10 | 1.249, 0.636 | 14.85 | 14.93 | 15.9 |
| 20 | 1.191, 0.755 | 6.18 | 6.17 | 13.2 |

The film curve hides most of this in a developed picture, as it does in a photograph.

**How the shift is split** (a convention; only the total can be measured): "clocks only" uses g = 1/u^t, "motion only" uses u^t/(emitted/seen). Their product is the full g.

## 3. Shape

- **Height.** Radiation holds the inner disc up to H = (3/2)(lambda/eta) GM/c^2 (DERIVED, agrees with the brief), only 0.09 to 0.1 GM/c^2 for the hero. Simulated discs turn opaque much higher, held by magnetic pressure: height/radius 0.11, 0.19, 0.31, 0.43, 0.55 at 1, 3, 10, 30, 100% of Eddington (Schnittman et al. 2013, READ). `model.py` follows a slow power law through those. The hero uses 0.10 at 0.6%.
- **Skin.** Even density in the body, an exponential skin, then a steeper Gaussian fall higher up, with a scale height that varies with the turbulence. No cut: the gas is thinner by e^-15 where the code stops looking. Heights are set so that a smooth disc turns opaque at the height above.
- **The outer edge.** There is no wall. Beyond some tens to hundreds of GM/c^2 discs of the heaviest holes are held together by their own gravity and should break into lumps (PRIOR; not re-read for this radius). So the rim thins, sinks and is torn by the turbulence itself. Where exactly is not known; 66 GM/c^2 is a choice. In a binary the edge is the tidal limit, which is known.
- **Pattern.** Patches in (ln r, azimuth, height), 8 octaves, born sheared, then sheared by the real orbital rate, dead after 0.6 of a local orbit. Rare values beyond 3 sigma are held near 3. Two generations in two rings overlap, with weights whose squares add to one. So it needs no history, never winds up and never pulses. Density is log-normal, contrast growing with height. Heat goes to thin sheets and to thin columns.

Measured on the hero at r = 20 (`stats.py`), Z being the height where it turns opaque:

| | Ours | Published |
|---|---|---|
| Density length along, across | 5.0, 0.43 Z | 3, 0.38 H (Beckwith et al. 2011, READ) |
| Tilt from the orbit | 10 deg | 9 deg density, 15 to 18 deg field (same; Davis et al. 2010) |
| Azimuth reach | 28 deg | 25 deg lumps (Schnittman et al. 2006, READ) |
| Midplane contrast | 0.58 rms | at most 2 between high and low (Hirose et al. 2009, READ) |
| Contrast at the photosphere | 4.9 rms, about 10 times each way | 10 times each way (Blaes et al. 2007, READ) |
| Life | 0.6 orbit | 0.3 orbit for lumps, 0.05 to 0.5 for turbulence |

Ours is longer along the orbit than the first source and lives longer than the third.

**What lights the outer gas** (middle view, share of eye light):

| r, GM/c^2 | 8-15 | 15-25 | 25-35 | 35-45 | 45-60 | 60-90 |
|---|---|---|---|---|---|---|
| Its own heat | 95% | 67% | 31% | 26% | 38% | 40% |
| Heat taken from the centre's light and given out again | 5% | 33% | 69% | 74% | 62% | 60% |
| Scattered light | 0 | 0 | 0 | 0 | 0 | 0 |

So nothing is lit like a cloud, but much of the outer glow is second-hand heat. Shares of heat itself are more even, since eye light rises very steeply
with temperature here. Half of that warming is taken to come from lit gas about one height away, which softens lit tops (the half is PRIOR).

## 4. Feeds: one system from 8 to 6.6e10 solar masses

Taken from `compact-look/feed.py`, rescaled and put into this density function: the spiral shocks, the bulge and spray where the stream lands, the
strands of the stream, the Roche-shaped companion, the idea of a rim moved by the turbulence, relief lit from the centre, and a wind that only
scatters. Changed: its flat straight rays became the bent path plus straight legs; its slope-based relief became real shadows; its grey light became
per-sample shifts; its spiral grooves (all one width) became patches of mixed age and scale.

A torn star uses the same stream on a near-parabola. Its disc is drawn round, though simulations give eccentric discs (0.6 to 0.9): not done.

## 5. Cost

Same rays, against a fine march of 1378 samples; hero view, 320 px wide, error = rms of ln(brightness) after a 3x3 mean. Measured counts.

| Setting | Gas samples a ray | Knots a ray | Error | Mean shift |
|---|---|---|---|---|
| used for the sheets | 424 | 15 | 0.02 | +0.6% |
| coarser | 277 | 15 | 0.05 | +1% |
| coarse | 187 | 15 | 0.14 | +1% |
| coarser still | 144 | 15 | 0.28 | -2% |
| cheapest | 116 | 15 | 0.46 | -8% |
| 7 knots a ray | 424 | 7 | 0.16 | 0 |
| 5 octaves instead of 8 | 424 | 15 | 0.17 | -8% |
| 3 octaves | 424 | 15 | 0.60 | -31% |
| baked grid only | 439 | 15 | 1.97 | -81% |

By eye "coarse" still looks right; its error is grain, which a denoiser removes. "Cheapest" does not.

**A baked density grid alone is not good enough.** With 224 x 768 x 64 cells the edges turn to teeth, because the sheared pattern crosses the cells at a
slant, and most of the light is lost. The grid is right for shadows and depth, which are smooth, not for the gas itself.

**What closes most of the gap: leap, and store the pattern** (`stored.py`, measured). Crops at the pixel size of a 1600 px picture, on lit gas in the
hero view, against the plain march on the same rays:

| | Samples a ray | of them only leaps | Error, pixel by pixel | Mean light |
|---|---|---|---|---|
| plain march | 352 | 0 | - | - |
| leaping | 183 | 39 | 0.06 | 0 |
| leaping, coarser steps | 116 | 35 | 0.17 | +1% |
| pattern stored, no leaping | 352 | 0 | 0.78 | +4% |
| stored and leaping | 182 | 39 | 0.78 | +4% |
| **stored, leaping, coarser** | **114** | 35 | 0.82 | +3% |

Near view, whole frame: leaping alone 311 to 146 samples, error 0.02, no light lost. With the stored pattern 22% of the light goes missing there (see the
last point below).

- *Leap.* From the depth grid keep, for each (radius, azimuth) and face, the greatest height with gas, widened by one leap. Above it a ray jumps 0.8 of the way down. Without the widening, black pits appear beside tall lanes.
- *Store.* The four coarse octaves of the present moment go into one map: 9 heights x 512 radii x 512 azimuths x 4 channels, 9.4 MB at 8 bits. The four fine octaves are added at each sample from the repeating texture. The large error is not loss: lumps sit slightly elsewhere between stored heights. By eye it is the same disc, a little rounder in its strands.
- *Slant the map.* Its columns must lie along the mean arm (azimuth + 5 ln r). With straight columns saw teeth come back.
- *Turn it back for light delay.* The map is of one moment; each sample turns it by orbital rate x delay. Leaving this out moves everything (error 1.6, light -42%).
- Blending two stored heights gives a pattern with less contrast than either, and the hottest spots carry much of the light, so light is lost. `stored` now gives the contrast back. That cure has not been measured yet.
- One height only (a flat map, as a sheet or a relief would use) gives error 1.4: walls and overhangs smear into columns.

**Against 8 ms for a disc filling 3024 x 1890.** This takes the budget of the sibling job `cloud/object-speed`, whose card speeds are assumptions, not
timings: 4e12 operations and 1.07e11 texture reads a second.

| Stage | Reads | Operations |
|---|---|---|
| Lay the map, once a frame | 2.4e6 cells x 8 = 1.9e7, 0.2 ms | small |
| Refresh depth, shadow and top maps, 1/60 a frame | 0.3 ms | |
| One ray: 79 full samples x 12, 35 leaps x 1 | about 980 | about 40,000, of them 4,000 for bending |
| All pixels, a ray each | 52 ms | 57 ms |
| A ray for every 4 pixels | 13 ms | 14 ms |
| A ray for every 8 pixels | 7 ms | 7 ms |

So **a ray per pixel does not fit, by about seven times.** One ray for every 8 pixels a frame, with the temporal reuse and denoiser that the march
already has, fits on paper. When the disc covers a tenth of the view, every pixel can have its ray. No time on a real card has been measured, and the
counts per sample (12 reads, 450 operations) are my own count of this code, not a compiled shader.

The sibling job's layer method finds the top in closed form and takes 29 reads and about 2,500 operations a pixel, 13 to 30 times less than this. It can,
because it draws one height per place: no overhangs, no gaps seen through, no separate depth of torn sheets. A sound split: its layer for the middle
distance, this march when the camera is close enough to see depth between sheets, the thin sheet beyond. All three read the same record and, now that
the pattern is stored, the same map. The hand-over between the layer and the march is not built or tested.

**Far away.** When H is under a pixel, the sheet takes over: same record, same surface law, same shift, one crossing. The thin-limit test is the hand-over
test: shift within 0.4%, light within 1%. The blend itself, and a check that it does not pop, are not built.

## 6. What we must build

One pipeline: the bent path pass gives pieces of ray; the one volume march samples local media along them; the disc is one such medium.
No second tree: the disc is one entry in the one octree, a node with a bound (torus of height 1.5 Z) and a record index.

| Piece | Exists | Missing | Inputs, seed | Memory | Cost | Distances | Needs | Cheapest, then better |
|---|---|---|---|---|---|---|---|---|
| Bent path as knots | `tools/objects/lensing-system/path.py` `trace`; WGSL lens is only `sky-and-lensing/lens-model.wgsl` | WGSL port with curved pieces kept | mass, spin | 8 knots x 48 B a ray, in the pass | about 8 Taylor steps, 2 to 4 k ops | hole over about 2 px | lensing system | straight ray outside 600 GM/c^2; full knots |
| March over knots | `dust-volume-march.wgsl:466` `main`, straight rays, camera-space froxels | local position, direction and g along a curved piece | knots | - | one cubic, about 60 ops a sample | near, middle | path | one loop, "local medium" branch |
| Disc record | `model.py` `Disc` | Rust/TS version, buffer layout | m, rate, spin, size, feed, seed | 512 x 6 floats = 12 KB a disc | once per disc, CPU | all | units, disc-elements table | shared unit-free tables by spin |
| Surface law and colour | `model.py` `channel`, `law`; `spectra.wgsl` | blackbody LUT per band; f16 textures | band set | 2048 x 3 + 24 x 160 x 3 | 2 fetches | all | band colours | one LUT per band set |
| Moving pattern | `swirl.py`; `bake-turbulence-3d.wgsl` | repeating 3D texture holding 4 octaves of rounded, ridge and coarse fields | seed | 128^3 x 4 x 8 bit = 8 MB, shared by all discs | 4 to 8 fetches | near, middle | - | 2 patches, 4 octaves; 4 patches, 8 octaves |
| Stored moment and top map | `march.py` `lay`, `levels`, `tops` | compute pass each frame | pattern, record, time | 9 x 512 x 512 x 4 x 8 bit = 9.4 MB, a third more with smaller sizes; top 0.3 MB | 0.2 ms by count | near, middle | pattern | 5 heights; 9 heights |
| Depth and shadow grid | `march.py` `bake`, `shadow` | compute pass, refreshed a slice at a time | record, time | 224 x 768 x 64 x 2 x 16 bit = 44 MB; half size 5.5 MB | full refresh about 1.1e7 cells x 200 steps, so spread over 60 frames | near, middle | pattern | quarter grid; full |
| Light of the centre | `model.py` `self_light` | background job | record | 22 x 14 x 3 | some seconds in Python, once a disc (17 s measured on two shared threads) | near, middle | path | as is |
| Companion, stream, wind | `feed.py` | WGSL; stream as a distance to a stored curve | masses, period, seed | 420 x 6 floats | stream: about 80 distance tests, so bound it | near, middle | stars-close surface | bulge and shocks only; all |
| Thin sheet | `compact-objects/disc.py`; `disc-elements` | WGSL, the blend with the march | record | - | 1 to 3 crossings | far | path | as is |
| Point light | - | total light by angle, table of 16 inclinations x bands | record | 1 KB | 1 fetch | very far | sheet | as is |
| Glare and curve | `telescope*.wgsl`, `film.wgsl`, `halation.wgsl` | the hue-keeping curve as an option | exposure | exists | exists | all | - | as is |

Order: path knots; record and colour; march with smooth disc (pass the thin and slab tests); pattern texture; stored moment and leaping; depth and shadow; sheet
hand-over; feeds; refresh budget and denoiser guides (first-surface radius, height and motion of the gas, not of the pixel).

Portable WGSL only: no 64-bit, no subgroups needed. Time must be wrapped by patch clock on the CPU, since 32-bit time loses the phase.

## 7. Not physical, or not known

- Colour strength is lifted 1.35 times at constant hue and lightness (Oklab), and white is set a little cooler than daylight, away from the disc's own colour, so gold stays gold. Both are switches in `develop.py` (`sat`, `white`); `sat=1, white=0` gives the plain daylight picture.
- Glare is 1% of the light, less than an ordinary lens has (10 to 15%), and a soft toe takes the faintest light to black, so that the hole reads black. `a=.1, toe=0` gives the ordinary lens, and then the hole fills with haze.
- The star field is lifted far above its true level beside such a disc (`sky_ev`): a real exposure would show no stars.
- The pattern imitates measured statistics. It is not a solved flow, so arms do not push gas about.
- Gas off the midplane turns at the rate of the plane below it. Turbulent speeds do not enter the shift.
- The corona is a thin scattering haze. Its X-rays are not modelled.
- Companion discs: opacity is grey, and shocks, bulge, spray and wind are shapes, not solutions.
