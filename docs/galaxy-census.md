# Galaxy census: a realistic population for every age

## For the owner, one page

**What was wrong.** The Surprise button picked from a list and nudged it. It gave far too many giants (about twenty times too many at 10¹¹ Suns, against galaxies of 2·10¹⁰) and almost no small galaxies, hardly any quiet galaxies below 6·10¹⁰ Suns, and no galaxy had a past. Near, middle and far galaxies followed different rules.

**What there is now.** One function. Give it a galaxy's name, how its dark halo grew, and a time. It works out the star formation history first, and everything else follows from that: stars by age and metals, gas, dust, black hole, size, bulge, bar, arms, clumps, mergers, and light in eight colours. The same name gives the same galaxy at any distance, in any order, at any age. No simulation is run.

**Is it right?** I drew more than 100,000 galaxies at each of six ages and laid them over the measurements.
- Numbers by mass: within 0.2 dex (a factor 1.6) from 3·10⁸ to 2·10¹¹ Suns, from today to 12 billion years back.
- Share of quiet galaxies, sizes, gas, metals, colours, bulges, bars, clumps, dust: inside the measured spread, or the gap is listed in §5 with its cause.
- The largest gaps: small galaxies form stars too slowly 8 to 12 billion years ago (a factor 2.5 to 3.5); there are too many giants above 3·10¹¹ Suns; the smallest quiet early galaxies are twice too large.
- The Milky Way, M31, M33, the LMC, M51 and M106 all fall inside the cloud of census galaxies of their own mass. Almagest's own real galaxies and presets are untouched.

**What you will see** (branch `cloud/galaxy-census-images`). 48 random galaxies today are mostly small, blue and shapeless, with a handful of real spirals and a few smooth red ones. Ten billion years back they are smaller, brighter, clumpy and rarely red. A cluster is red and smooth, an empty region blue and spiral. One galaxy is followed from two small clumps to a gas-poor spiral.

**What changes for you.** Nothing yet. Add `?census=1` to the address and Surprise draws from the census. It picks interesting galaxies more often, by a stated weight, and each one is a galaxy that exists. To make it the default, set `USE_CENSUS` in `surprise.ts`.

**What must be built** before the live renderer can show all of it: thick, bent discs with giant clumps; discs buried in dust; star colours that follow the history by radius. See §6.

**How sure.** No paper could be opened from here (arXiv is blocked), so measured values come from public data tables, abstracts and search excerpts, and some from memory. Every one is labelled in `tools/objects/galaxy-census/measurements.json`. The sizes, bulge shares and satellite shares rest on memory and should be checked first.

## 1. The law

Code: `src/photometric/census/`. Constants: `LAW` in `galaxy.ts`. Cost: §10. A record is about 95 numbers (0.8 kB), 32 of them its light by age and band; the history adds 5 × 37 numbers, kept only for a near galaxy.

| Step | Law | Source | Kind |
|---|---|---|---|
| Halo growth | mean rate of Fakhouri+ 2010; has a closed form, (M/10¹²)^-0.1 linear in 1.11 z − 0.11 ln(1+z), because the expansion rate cancels; each halo has its own speed (0.22 in ln) | rate PRIOR, closed form DERIVED | exact integral of an approximate law |
| or | your own tree: log mass at given times | `cloud/early-universe` | exact |
| Star formation | infalling gas × efficiency(halo mass, z), double power law as in Moster+ 2018, constants fitted here; own scatter 0.12 dex, slow 0.16 dex over 1.2 Gyr, fast 0.2 dex over 60 Myr (wider early and in dwarfs) | fitted | approximate |
| Extra early efficiency | up to 0.97 dex by z = 9 | fitted to Webb counts; **cause unknown** | stand-in |
| Falling quiet | a halo above its own limit (10^12.17 with 0.32 dex spread) stops; satellites wait about 3.3 Gyr, then stop in 0.6 Gyr | form after Wetzel+ 2013, fitted | approximate |
| Mergers | every arrival drawn from the halo merger rate (Fakhouri+ 2010), sinking time Boylan-Kolchin+ 2008 × 1.3; the ones still sinking **are** the satellites | PRIOR | one process for both |
| Bulge | discs broken by mergers, stars born in the centre of restless discs, gas-rich discs that shrink when they fall quiet | after Hopkins+ 2009 | approximate |
| Size | disc follows halo radius; bulge from binding energy, puffed up as the halo grows | fitted by hand to van der Wel+ 2014 | approximate |
| Molecular gas | star formation × depletion time | Tacconi+ 2018, steeper with mass | published fit |
| Atomic gas | median by mass, tied to star formation and spin | xGASS; rise with z set by hand | approximate |
| Oxygen | mass and star formation | Curti+ 2020; falls above z = 3 | published fit, PRIOR constants |
| Dust | molecular gas × metals, steeper below 12+log O/H = 8.6; atomic gas counts 0.13 in small galaxies to 0.63 in the biggest | second pass: tilt set on Casey+ 2026 stacks | approximate |
| Disc height | 3.2 / (rotation over random motion), more in dwarfs | second pass: Yu+ 2026, 2631 edge-on discs from Webb (SECONDHAND) | fitted |
| Hidden young light | share by mass | Whitaker+ 2017 | published fit |
| Light | sum over the history with the renderer's own star table | `default_sed_v2.json` | exact for a stepped history |
| Black hole | follows bulge and stars, 0.45 dex scatter; activity flickers over 20 Myr | by hand; only active galaxies checked | weak |

**Fit.** 19 constants against 107 values (numbers by mass, quiet share, star formation, cosmic rate, at eight ages), `fit.py`. Typical miss: 1.35 error bars.

## 2. Two ways to ask

`trueDraw(seed, wish)` follows nature. `showcase(seed, wish)` multiplies nature's odds by `interest(g)`, in `population.ts`: more for mass up to 6·10¹⁰ Suns, arms, bar, ring, clumps, gas, and most of all a merger in progress. The weight never changes a galaxy, only which is picked. A wish can fix age, mass, kind and surroundings; the rest follows with its real spread.

## 3. Hand-over

- **`cloud/early-universe`:** `census.record(ids, Mh, z, infall=…, path=…)` in Python replaces `galaxies.record`. It runs the same TypeScript, so there is no second law. That branch had not taken it over when this was written.
- **`cloud/nebula-census`:** star formation by radius and age from `Past`, gas mass and scale, oxygen and its gradient. `drawn.ts` already passes `starFormationRate`, `molecularFraction`, `gasFraction` and `gasOH`, which that branch reads.

## 4. Before and after

`curves/` on the images branch; numbers in `curves/report.json`. Miss in dex unless stated.

| Relation | Before | After |
|---|---|---|
| Numbers by mass, today | wrong shape: 10 to 1000 times | −0.17 to +0.12 below 2·10¹¹; +0.78 at 3·10¹¹ |
| Numbers by mass, z = 0.35 to 4 | deep field: fair, too many small ones at z = 0.35, too few big | −0.16 to +0.20; +0.24 to +0.41 at 3·10¹¹ for z < 2 |
| Numbers, z = 6 and 8 | few | −0.24 to +0.02 |
| Star formation at fixed mass, today | fair above 10¹⁰, 0.4 low at 10⁹ | −0.05 to +0.12, scatter 0.30 |
| the same, z = 1 to 4 | none | −0.15 to +0.17 above 3·10¹⁰; −0.18 to −0.28 at 10¹⁰; **−0.41 to −0.54 at 10⁹** |
| Quiet share, today | about 0.03 below 6·10¹⁰ | within 0.07 up to 3·10¹⁰; 0.85 at 10¹¹ (surveys: 0.46 to 0.85) |
| Cosmic star formation, stars | none | within 0.17; stars +0.2 and +0.4 at z = 6 and 8 |
| Atomic, molecular gas over stars | medians good, no quiet tail | −0.4 to +0.2; massive ones low, where surveys see only limits |
| Oxygen, today, z = 2.3, z = 6 | today only | ±0.06; ±0.15; −0.22 to +0.06 |
| Metals of stars | none | −0.05 to +0.17 |
| Mean dust mass | none | −0.33 to +0.26; +0.36 for small galaxies at z = 0.25 (first pass: −0.44 for the biggest there, now −0.19) |
| Disc height over length, above 10¹⁰ | 0.17 at z = 0.25, 0.22 at z = 2 (first pass) | 0.25 and 0.34; 0.42 at z = 3 (measured 0.25 ± 0.03; 0.37 ± 0.03 beyond z = 1.5) |
| Intrinsic u−r, star-forming | not checked | on the blue side of the green valley of Schawinski+ 2014; 0.2 to 0.4 redder than GAMA's fitted colours |
| Galaxies about to join one of a quarter of their mass or more, above 10¹⁰ | not checked | 2.5% today (GAMA pairs 2.1%); 3.3% 8 billion years ago (about 6%): **too few early** |
| Size, star-forming | no evolution | −0.15 to +0.03 |
| Size, quiet | none | ±0.12 at 10¹¹; **+0.1 to +0.3 at 3·10¹⁰** |
| Bulge share | too low above 10¹¹·³ | within 0.12; spheroids hold 49% of all stars (measured 50%) |
| Bars, big discs, z = 0, 0.75, 1.5, 2.5 | 0.50 today | 0.48, 0.27, 0.13, 0.05 (measured 0.25–0.5, 0.21–0.32, 0.15–0.2, 0.08–0.14) |
| Clumpy share, z = 0 to 2.75 | none | 0.03, 0.26, 0.47, 0.64 (measured 0.05–0.25, 0.22–0.45, 0.4–0.65, 0.45–0.65) |
| Colour g−r, blue and red ones | not checked | blue −0.10 to −0.01; red −0.06 to −0.04 |
| Satellite share | none | −0.12 at 3·10⁹, +0.12 at 3·10¹¹ |

**From dot to disc.** Tests show that a galaxy drawn 2.5 pixels wide and 12 pixels wide has the same light and colour within 6%, and that the drawn light equals the record's when dust is taken out, within 8%.

## 5. Gaps and their causes

1. **Dwarfs form stars too slowly at z = 1 to 4.** The measured rates and the measured numbers disagree with each other: at the measured rate, small galaxies would double too fast for the counts seen later. The fit sided with the counts. Known in the literature (I recall Weinmann+ 2012, Leja+ 2015: PRIOR).
2. **Too many giants above 3·10¹¹.** Mergers feed them too well, and surveys lose their faint outskirts. Both push the same way; I cannot say how much is which.
3. **Quiet galaxies of 10¹⁰ to 3·10¹⁰ too large early on.** They should be denser. The shrinking step uses one factor for all.
4. **Faint ultraviolet counts at z = 4 to 6 are 0.5 to 0.8 dex low**, from cause 1. Bright ones at z = 8 are too many: the extra early efficiency lifts big and small alike.
5. **Satellite share too flat with mass.** Sinking times use the halo's mass at arrival, with no stripping.
6. **Black holes of quiet galaxies, clustering, rings, activity by mass:** drawn, but not checked against numbers. Clustering needs the positions of `cloud/early-universe`.
7. **ALFALFA's gas counts** hold a few held-out galaxies among 22,000, so they are shown and were not fitted. The brief also asks for morphology by surroundings; only the quiet share was plotted.

## 6. What must be built

| Piece | Now | Missing | Cost | Cheapest good version |
|---|---|---|---|---|
| Thick, bent, clumpy discs | `clumpVdi`, `thick` | discs up to 0.6 of their length thick, bent midplanes, 5 to 10 giant clumps that move | 9 distance tests a sample | fields in `paint/draw.py`, in the existing march |
| Stars by age and radius | one disc age | scale length and colour for three ages from `Past` | 3 instead of 1 light terms a sample | the three layers of `paint/draw.py` |
| Buried discs | columns to a few magnitudes | stable steps in thick gas | none extra | exact step integral, as in `draw.py` |
| Far galaxies in bulk | `deep-field.ts` | census lists baked per sky cell, sorted by brightness | 0.1 to 0.2 ms each, once, in a worker | bake; then a smooth fit of the record for the faintest |
| Tidal tails that follow an orbit | merger simulation | start it from the record's `next` and `last` | as now | `drawn.ts` sets stage, ratio, types; orbit angles are random |

The live renderer: §9.

`cannotDraw(g)` in `drawn.ts` names what the live renderer lacks for any one galaxy.

## 9. Second pass: the live renderer uses the record

`hand.ts` prints what the record says beside what the renderer builds. Before this pass:

| Galaxy (eight.json) | r light, record / drawn, 10⁹ Suns | g−r without dust, record / drawn | dust, record / drawn, 10⁶ Suns |
|---|---|---|---|
| spiral, 6·10¹⁰ | 32 / 24 | 0.54 / 0.57 | 10 / 33 |
| barred spiral, 4·10¹⁰ | 20 / 20 | 0.62 / 0.59 | 12 / 57 |
| spiral edge-on, 5·10¹⁰ | 26 / 24 | 0.58 / 0.55 | 19 / 78 |
| lenticular, 6·10¹⁰ | 18 / 20 | 0.76 / 0.65 | 0.6 / 9.6 |
| elliptical, 1·10¹¹ | 36 / 28 | 0.74 / 0.78 | 1.7 / 10 |
| dwarf, 1·10⁹ | 2.7 / 0.5 | 0.20 / 0.51 | 2.1 / 9.6 |
| early clumpy, 2·10¹⁰ | 100 / 9.4 | 0.09 / 0.57 | 39 / 99 |
| early dusty spiral, 6·10¹⁰ | 260 / 25 | 0.08 / 0.58 | 282 / 534 |

Every galaxy had the same stars. Young ones got a tenth of their light. After it, light and mass agree to 1%, g−r to 0.03, dust to 15%.

**What was wrong, and what each change did.** One pipeline; every line is a setting or a rule of the shared model, and without `ages` the catalogue, budget and star map are as before.

| Cause | Change | Effect |
|---|---|---|
| Light was worked back from mass with one fixed mixture of stars | the record's light goes in directly | early galaxies ten times brighter, dwarfs five |
| Star ages and metals fixed: 10 billion years and solar for spheroids | `ages`, 24 numbers (`makers/galaxy/physics/star-ages.ts`): share, age, metals, gradient and scale length of four age groups, and of the spheroid | colour follows the history |
| Ideal camera kept the white balance made for Hubble's I, V, B filters while looking through visible ones: old stars, 1.5 : 1 : 0.77 in light, came out neutral grey | a preset's balance holds for its own filters only (`displayStretch`) | cream centres and ellipticals. **This changes the default view of every galaxy, not only the census** |
| Young light was 1 to 2% of the disc and shared the arms of the old stars | under 10 Myr and the clumped part of 10–100 Myr: own profile, narrow ridge on the shock. Rest up to 1 Gyr: moved on by the drift, broad. Old: arms at half strength | blue knots strung along the inner edge, smooth old disc |
| `clumpVdi` only brightened nebulae | giant clumps in the young light and, weaker, in what drifts out of them (`giants` in `stellar-field.wgsl`) | lumps in early discs |
| Young stars always in a layer a quarter of the disc's height | up to 0.6 of it when clumpy | early discs thick in blue light too |
| Dust three to seventeen times the record's | `dust` solved so that the renderer's own gas disc holds the record's dust mass | right amount; lanes in gas-poor spirals become fainter |

**Cost on the graphics card.** The star map takes two more arm sums and one two-octave noise per texel, once per galaxy. The march reads the same texture (four channels instead of two, same format and memory) and adds one height function a sample. No new pass, buffer or binding.

**Result.** `live/before_after.png` on the images branch: eight kinds, 512 px, software WebGPU, one camera, the instrument left at its defaults (Ideal camera; its automatic exposure may move by 6% at most). "Before" is the first pass, with the old white balance.

| Galaxy | Centre, red over blue on the screen | What the eye sees |
|---|---|---|
| spiral | 0.93 → 1.13 | grey disc → cream, bright knots along the arms |
| barred spiral | 0.91 → 1.16 | grey → golden bar, knots on thin outer arms |
| spiral, edge-on | 0.92 → 1.20 | grey → warm; **dust lane weaker** |
| lenticular | 0.91 → 1.24 | blue-grey → golden |
| elliptical | 0.95 → 1.23 | grey-white → cream, the core keeps its shape |
| dwarf | 0.81 → 0.95 | a few dots → a patchy blue-white disc with ionised knots |
| early, clumpy | 0.93 → 0.96 | dim grey haze → bright, lumpy, blue-white |
| early, dusty | 1.08 → 1.08 | half blacked out → bright arms round a red heart |

**Rounds** (`rounds/live_*`): clumps ran on into empty space (3); dots in dwarfs were blamed on noise and on clusters before the ionised regions were found (4, 5); that wrong diagnosis cost the spirals their knots (6), which were then put back. Drawing passes cost the same within the scatter of this machine. In the five kinds timed the same way, a view took between 1% less and 35% more time to settle, **25% more in the middle; why is not known**. Some of these runs shared the machine with tests. No real graphics card has run this.

## 10. Second pass: star formation by age, far galaxies, cost

`universe/census/formation.ts`. `formation({ name, path, t })` gives the light of four age groups (under 10 Myr, 10–100, 100–1000, older) and their place; `.at(R)` returns light per kpc², age, metals, share in clumps, drift past the inner edge of the arm, spread and height; `formationTable` returns 32 rows of 28 floats, square-root spaced, read back within 2%. `recall(record)` starts from a record.

- **Exact:** the groups add up to the record's light in all eight bands (tested to 10⁻⁹) and, spread over disc and spheroid, to 1%.
- **Places:** the drift is (disc turning − pattern turning) × age, with the pattern in step with the disc at 3 scale lengths (PRIOR), 1.2 bar lengths with a bar. Clumps thin out in 45 Myr (PRIOR). Studies of Milky Way clusters agree that no age gradient can be seen past about 50 Myr, and disagree on whether there is one before (SECONDHAND).
- **Checked:** 75 to 97% of a steady rate's far ultraviolet comes from the last 100 Myr; quiet and star-forming galaxies fall on the right sides of the green valley in dust-free u−r (Schawinski+ 2014) and in NUV−r as seen (4 to 5; Salim 2014). All SECONDHAND.

**Far galaxies.** `universe/census/sprite.ts`: three parts (spheroid, disc, young disc), each a few Gaussians, 16 floats. Total light and colour equal the record's exactly at any blur; half the light lies within the record's half-light radius to about a third. No arms, dust lanes or clumps: use it below some 8 pixels. Not wired into `deep-field.ts` yet.

**Cost**, one core of this cloud machine (Xeon, 2.1 GHz), `speed.mjs`:

| | first pass | now | asked |
|---|---|---|---|
| a record today, 10¹⁰ to 10¹³·⁵ Suns of halo evenly | 168 µs | 28 µs (22 for the smallest, 34 for the biggest) | 20 |
| a record at z = 1, 3, 8 | 131, 92, 47 µs | 24, 18, 8 µs | 20 |
| a cell of 100 galaxies, evenly in log mass | 15.2 ms | 2.7 ms | 2 |
| a cell of 100 as nature draws them | — | 2.6 ms | 2 |
| a sprite | — | 0.65 µs | |

**The target is met beyond z = 3 and missed today by a quarter to a half.** What remains is spread evenly: some 37 rungs of the climb at 0.3 µs, 5 to 9 µs for mergers, 6 µs once a galaxy. Going further needs the climb in WebAssembly or fewer rungs. The faster code gives the same galaxies: the median mass, light and size moved by under 0.01 dex up to z = 6, one galaxy in twenty by more than 0.06 dex in size. Binned as the surveys are (z = 0 to 8, same seeds), numbers by mass moved by 0.02 dex at most, quiet shares by 0.03, star formation by 0.08, sizes by 0.02, the share of spheroids by 0.10 in one bin and 0.04 elsewhere. Galaxies of one cell should be asked at one cosmic time; each new time costs a table of about 10 µs.

## 7. How the pictures are drawn

`paint/draw.py` marches old, middle-aged and young stars, nebulae and dust, all normalised to the record. Linear light, glare, film curve; no survey stretch. `noise.py` and `film.py` are from `cloud/early-universe`. **Cost of one covered pixel:** 56 steps, each up to 3 fractals of up to 7 octaves and 9 clump tests; about 30 s a megapixel on 4 cores. Biggest item: the fractals. Cut already made: outskirts at a third of the resolution. Next cut: a stored map of the two fractals (18 noise calls become 2 reads).

**Rendering research** (nothing read in full; ABSTRACT unless marked).

| Source | Taken, or warned by |
|---|---|
| TNG50-SKIRT Atlas, Baes+ 2024 | draw with and without dust as a test |
| Synthetic JWST TNG50, Guzmán-Ortega+ 2025 | keep telescope look apart from the clean one |
| TNG50 JWST morphology 2024 | mock galaxies look too smooth in blue light |
| Illustris images, Torrey+ 2015 | without dust and nebulae discs look like plastic |
| FIRE-2 mocks 2020; FIREbox 2025 | dust from metals and cool gas, not a mask |
| FIRE gallery (SECONDHAND) | absorption alone is enough for a still |
| Young-star resampling 2025 | many small young sources, not a few big |
| Hildebrand, Magnor & Fröhlich 2006 | march with scattering |
| Kaehler & Abel 2012; formation film | colour by age: old smooth, young grainy |
| Naiman+ 2017; AVL notes | light and dust as separate fields; huge brightness range |
| Vidal (BUF) 2015 | shear the noise with the rotation; 5 minutes a frame |
| Gaia Sky 2025 | channel split; billboards give no real dust depth |
| Moinet & Neyret 2023, 2025; Bizard & Neyret 2018 (SECONDHAND) | skip empty space; noise in spiral coordinates |
| Lupton+ 2004 | survey colours are a display choice |
| GalSim, DC2; diffusion models 2024–25 | dwarfs as disc plus knots; compare whole sheets, not single images |
| Elmegreen+ 2003, 2005, 2014; Xilouris+ 1999; De Geyter+ 2014; Dalcanton+ 2004 (SECONDHAND) | texture slope, clumps edge-on make chains, arm contrast 2.5 to 6, dust half as high as stars, no clean lane in dwarfs |

**Target list against the final sheets.** Shown: mostly small galaxies; clumps early; red smooth spheroids; arm contrast; lanes in big edge-on discs, patches in dwarfs; colour change across discs; soft outer edges; tails; companions; thicker early discs; bars and rings. Weak: pink nebulae (true, but small at this scale); bent-up outer discs; shells; boxy ellipticals. Not shown: jets, active centres.

**Second pass over the painter** (seven looks; `rounds/` on the images branch). Each named fault and its cause:

| Fault | Cause | Fix |
|---|---|---|
| Edge-on early discs: white blades with a dark line | discs a third too thin; every gas layer drawn as a thin lane | heights from Webb; a thin lane only where the disc turns fast and calmly; flaring; bent midplanes |
| Fur round small discs | threads of gas drawn at full contrast where no stars form | threads and young stars end near 2.5 to 3 scale lengths |
| Dust as noise | the same noise in all directions | noise on a cone of angle and ln R, sheared by the disc's turning: eddies longer along the flow than across it, fading in dwarfs, which barely shear |
| Largest arms too regular | one clean wave | each arm has its own bends, gaps and change of winding |
| All early galaxies blue-white | birth clouds too thin; dust mixed evenly with stars, which greys; blue scattered light inside opaque dust | clouds from the record; a dust skin on dusty, restless discs; scattered light dim and red at depth |
| Early ellipticals burnt out | film shoulder too short | above the knee light prints as its square root, colour kept |
| Round white clumps (made worse twice before it got better) | clumps too bright and laid on top | exponential hearts bent by the gas, smaller share |

**Pairs and groups.** `pictures.py group pairs`. Partners come from the record's own next merger; satellites sit at radii drawn from a halo profile, directions at random.

**What still gives it away.**
1. Painter: everything is slightly soft, as if seen through mist; real discs are grainier. Dusty early galaxies reach tan, not red. Tidal tails are two matching curls. A dark seam crosses some edge-on barred discs at the centre.
2. Live: dust lanes are faint in ordinary spirals. The amount now follows the record, and the old lanes owed part of their strength to two and a half to five times too much dust. Edge-on, the lane is weaker than before.
3. Live: early discs end in too neat a rim and their light is close to white. Where dust is extremely thick (optical depth near 100) a dark patch with straight edges shows in the middle; it was there before, larger, and is a fault of the march, not of the record.
4. Live: ionised regions in dwarfs are too alike in size and brightness, and whitish.
5. Record: too few pairs early on; star-forming discs 0.2 to 0.4 redder in u−r than GAMA's; small galaxies at z = 0.25 hold 0.36 dex too much dust.

Next pass: dust as a screen of clouds in the live gas field for restless discs; a spread of sizes for ionised regions; tails from an orbit.

## 8. Choices made without asking

- The record is TypeScript, called from Python, rather than two copies that drift apart.
- Popesso+ and Speagle+ were averaged for star formation, since they differ by up to 0.5 dex at the top.
- "Empty region" thins haloes by their own clustering at low density; it is a weight, not a place in a map.
- Held-out galaxies and samples built on them were left out, which removes most dust-to-gas fits and all black hole relations for quiet galaxies.

**Downloads to ask for:** access to arxiv.org, first for van der Wel 2014, Driver 2022, Weaver 2023, Curti 2020, Popesso 2023 and Moster 2018.
