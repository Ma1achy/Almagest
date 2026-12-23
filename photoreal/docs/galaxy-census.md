# Galaxy census: a realistic population for every age

## For the owner, one page

**What was wrong.** The Surprise button picked from a list and nudged it. It gave far too many giants (about twenty times too many at 10¹¹ Suns, against galaxies of 2·10¹⁰) and almost no small galaxies, hardly any quiet galaxies below 6·10¹⁰ Suns, and no galaxy had a past. Near, middle and far galaxies followed different rules.

**What there is now.** One function. Give it a galaxy's name, how its dark halo grew, and a time. It works out the star formation history first, and everything else follows from that: stars by age and metals, gas, dust, black hole, size, bulge, bar, arms, clumps, mergers, and light in eight colours. The same name gives the same galaxy at any distance, in any order, at any age. No simulation is run.

**Is it right?** I drew more than 100,000 galaxies at each of six ages and laid them over the measurements.
- Numbers by mass: within 0.2 dex (a factor 1.6) from 3·10⁸ to 2·10¹¹ Suns, from today to 12 billion years back.
- Share of quiet galaxies, sizes, gas, metals, colours, bulges, bars, clumps, dust: inside the measured spread, or the gap is listed in §5 with its cause.
- The largest gaps: small galaxies form stars too slowly 8 to 12 billion years ago (a factor 2.5 to 3.5); there are too many giants above 3·10¹¹ Suns; the smallest quiet early galaxies are twice too large.
- The Milky Way, M31, M33, the LMC, M51 and M106 all fall inside the cloud of census galaxies of their own mass. Rosse's own real galaxies and presets are untouched.

**What you will see** (branch `cloud/galaxy-census-images`). 48 random galaxies today are mostly small, blue and shapeless, with a handful of real spirals and a few smooth red ones. Ten billion years back they are smaller, brighter, clumpy and rarely red. A cluster is red and smooth, an empty region blue and spiral. One galaxy is followed from two small clumps to a gas-poor spiral.

**What changes for you.** Nothing yet. Add `?census=1` to the address and Surprise draws from the census. It picks interesting galaxies more often, by a stated weight, and each one is a galaxy that exists. To make it the default, set `USE_CENSUS` in `surprise.ts`.

**What must be built** before the live renderer can show all of it: thick, bent discs with giant clumps; discs buried in dust; star colours that follow the history by radius. See §6.

**How sure.** No paper could be opened from here (arXiv is blocked), so measured values come from public data tables, abstracts and search excerpts, and some from memory. Every one is labelled in `tools/objects/galaxy-census/measurements.json`. The sizes, bulge shares and satellite shares rest on memory and should be checked first.

## 1. The law

Code: `src/photometric/census/`. Constants: `LAW` in `galaxy.ts`. Cost measured on one core of this cloud machine: 0.12 to 0.23 ms a galaxy, satellites and mergers included. That is slower than the microseconds asked for a far galaxy; see §6. A record is about 60 numbers (0.5 kB); the history adds 5 × 64 numbers (2.6 kB), kept only for a near galaxy.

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
| Dust | gas × metals, steeper below 12+log O/H = 8.6 | by hand; usual fits use held-out galaxies | approximate |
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
| Mean dust mass | none | −0.28 to +0.21; +0.42 for small galaxies at z = 0.25 |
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

**Tried in the live renderer** (`live.mjs`, software WebGPU, 256 px, about 2 to 3 minutes a galaxy; `sheets/live_*.png`). Four census galaxies load and draw. The spiral and the elliptical look right in shape. The elliptical is grey where its history asks for cream. The dwarf is small and nearly smooth, with few young knots. The early clumpy disc shows no giant clumps: `clumpVdi` only brightens nebulae. These are the rows above. The test also exposed bars that were too strong in small and early discs, a fault of the record, now fixed.

`cannotDraw(g)` in `drawn.ts` names what the live renderer lacks for any one galaxy.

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

**What still gives it away.** Dust threads are noise, not flow. Arms are too regular in the largest spirals. Discs seen edge-on lack a separate thin bright layer. Next pass: flow-driven texture, broken arms, two-layer discs.

## 8. Choices made without asking

- The record is TypeScript, called from Python, rather than two copies that drift apart.
- Popesso+ and Speagle+ were averaged for star formation, since they differ by up to 0.5 dex at the top.
- "Empty region" thins haloes by their own clustering at low density; it is a weight, not a place in a map.
- Held-out galaxies and samples built on them were left out, which removes most dust-to-gas fits and all black hole relations for quiet galaxies.

**Downloads to ask for:** access to arxiv.org, first for van der Wel 2014, Driver 2022, Weaver 2023, Curti 2020, Popesso 2023 and Moster 2018.
