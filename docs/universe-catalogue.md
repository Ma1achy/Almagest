# The universe catalogue (23 December 2026)

**In one paragraph.** One seeded universe can now be asked questions from TypeScript, in web workers: what is over this brightness in this view, what lies within this radius, what is this galaxy at this time. Any place, any cosmic time, no edge, no repeat, no grid. Large haloes are peaks of the same starting field as `cloud/early-universe` and `cloud/cmb`; small ones follow a law; every halo carries its whole family and past through the census record. The known shortfall in clustering is found and fixed. Two things are not good enough: **making the web takes a quarter of a second a tile, so a cold wide view takes half a minute to a minute, not 100 ms**; and **bright star-forming spirals are nearly missing**, because the census's discs hide too much of their own light.

**Labels.** ABSTRACT: read in an abstract or excerpt from a search tool. PRIOR: from memory, not checked. DERIVED: worked out here. MEASURED: by the scripts named. No paper could be opened in full from this machine (arXiv is blocked), so nothing here is marked READ.

Code: `src/universe/`. Tools and checks: `tools/objects/universe/`. Tests: `tests/unit/universe.test.ts`. Pictures: branch `cloud/universe-catalogue-images`.

## 1. The interface

`src/universe/interface.ts` is the contract, with comments. It follows section 15 of `universe-architecture.md`. Additions are marked (+) there:

| Question | Call | Notes |
|---|---|---|
| View cone on the light cone | `find(cone, max)`; `look(cone)` in the same thread | Brightest first; cut by magnitude (observed r, shifted) or by flux in any weights of the eight bands |
| All within a radius | `within(place, radius, clock, leastHalo)` | |
| This galaxy at this time | `record(address, eta)` | Same bits as the entry |
| Next ones on a flight | `ahead(cones)` | Each leg only what is new |
| Too faint to list | `mean(cut)`, times `density(tile, eta)` | Same fade weight as the entries, so nothing counts twice |
| Search | `pick(wish)`, `search(wish, near, many)` | Kind, mass, halo, density, shape of the web, distance to a cluster, company |
| Its partner | `pair(address)` | With the way to the merging |
| Keep and restore | `save()`, `load()` | About 0.1 MB for 1000 haloes |

**Clocks.** There are no modes, only numbers: `eta(X) = etaNow - s |X - origin|`. s = 0 is one global now. s = 1 with the origin at the camera is light delay with the clock running. s = 1 with the origin at home is the stopped clock: every place keeps one age, and flying out is going back.

**What differs from section 15**, and why:
- `HaloTile` lists only haloes that stand alone today, so `ends` is always 9 and `parent` -1. What was swallowed is in the family of its host.
- Levels 10 to 12 are the law's, not peaks'. The calls are the same.
- Light is worked out at the galaxy's own time, in steps of 1 Mpc of conformal time (3.3 Myr today), not between fixed knots: knots 1 Gyr apart would lose every burst.
- A family shares one moment, that of its central galaxy.
- Edits to `HaloTile` contents are not possible; edits work on galaxies.

**Workers.** `pool.ts` splits a search by the tiles of level 7 and joins the parts. One worker and three give the same bytes (tested).

## 2. How it works

1. **Noise.** Bit for bit the hash of `web.py`. It must never change on one side only.
2. **Field.** A tile of level L (64 cells of 512 / 2^L Mpc) adds its own octave to its parent's field. The kernels are round and pass nothing above half the lattice's finest wave, so each is a table of |k| and most of each transform is left out. The loops are 10 kB of WebAssembly (`kernels.as.ts`, AssemblyScript), which also fixes every rounding.
3. **Haloes over 2.6×10¹² Suns** are peaks on levels 6 to 9. A tile decides which are real from its own peaks and its ancestors', never from a neighbour.
4. **Smaller ones, to 4×10⁹,** are drawn cell by cell from the published numbers and clustering, given the density there, and only where no peak has gathered the matter. Finding them as peaks would need 8, 64 and 512 times as many tiles.
5. **Families.** Everything that ever fell into a halo is the census's own list for that halo. So the partner a record says will merge next is a galaxy one can fly to. Before it falls in, it is a galaxy of its own on the shell of matter that arrives at that time; afterwards it orbits, sinks and goes out as its stars are added. This is why z = 2 and z = 8 need only the coarse tiles: early galaxies are found from what they became.
6. **Search.** The tree is opened only where the brightest possible galaxy of a level could pass the cut. After a move under 0.25 Mpc and a turn under 3 degrees, only the last candidates are looked at again.

## 3. What was wrong before, and is fixed

**The clustering shortfall.** The Python made haloes 9 to 35 % too weakly clustered. Two causes:
- *Its yardstick.* It compared counts in cells of 16 Mpc, where matter is far from linear. Here clustering is read from the large-scale starting density at each halo's birthplace, which is exact for a Gaussian field.
- *The barrier.* The height at which a patch collapses was too low for rare haloes. Small test boxes hid this. In 0.38 Gpc³ it made 4 times too many haloes of 2×10¹⁴ at z = 1; in 0.1 Gpc³, 11 to 19 times too many of 1 to 2×10¹³ at z = 4. Rare things made common cluster like common things.

The barrier is now `1.686 + beta sigma`, beta 0.5 with spread 0.5, one draw a cell (Paranjape, Sheth & Desjacques 2013: form ABSTRACT, the two numbers PRIOR; Castorina et al. use 0.5, ABSTRACT). **Nothing was tuned**, and numbers and clustering come right together (MEASURED, two boxes of 400 Mpc):

| z | log mass | Clustering, old | New | Tinker+ 2010 | Number over Sheth & Tormen, old | New |
|---|---|---|---|---|---|---|
| 0 | 13.6 | 0.88 | 1.42 ± 0.05 | 1.42 | 0.64 | 0.55 (edge of the ladder) |
| 0 | 13.9 | 1.15 | 1.73 ± 0.06 | 1.72 | 1.04 | 0.87 |
| 0 | 14.2 | 1.46 | 2.20 ± 0.08 | 2.14 | 1.56 | 1.05 |
| 0 | 14.6 | 2.14 | 3.38 ± 0.12 | 3.08 | 1.64 | 0.85 |
| 1 | 13.6 | 2.09 | 3.16 ± 0.11 | 3.11 | 1.30 | 0.63 (edge) |
| 1 | 13.9 | 2.66 | 4.17 ± 0.17 | 4.00 | 2.74 | 0.83 |
| 1 | 14.2 | 3.72 | 5.73 ± 0.34 | 5.23 | 4.19 | 0.81 |

**`cloud/early-universe` still has the old barrier.** Its haloes and these agree in place, not in number. The change there is two lines.

**sigma 8 is 0.8102.** Planck 2018 gives 0.811 ± 0.006 (ABSTRACT). The 0.823 of `cloud/cmb` is no rival measurement: it is what that branch's own Boltzmann code makes of the Planck amplitude. It should scale its result by 0.984.

**Names.** The shared hash adds the band number and then folds in x, so cell x of band b and cell x xor 1 of band b+1 can be the same number. For the noise this does no harm that I could see (those cells lie far apart), and it must stay. For names it gave two galaxies one name; a test found it. Names now have the level in the seed. So names differ from the Python's.

**The edge of a halo.** Published halo numbers are for masses inside 200 times the *mean* density; the census places satellites inside 200 times the *critical* density, a radius about 1.5 times smaller today. Here satellites use the mean. This filled a hole in the clustering at 1 to 3 Mpc.

## 4. Laws and sources

| Law | Numbers | Source | Label |
|---|---|---|---|
| Expansion, matter | h 0.6766, matter 0.3111, baryons 0.0490, n_s 0.9665 | Planck 2018 VI, table 2 last column | headline values ABSTRACT, these digits PRIOR |
| Transfer function | with wiggles | Eisenstein & Hu 1998 | PRIOR, as the Python |
| Halo numbers | 0.3222, 0.707, 0.3 | Sheth & Tormen 1999 | PRIOR |
| Halo clustering | B 0.183, b 1.5, c 2.4, rest by overdensity | [Tinker+ 2010](https://arxiv.org/abs/1001.3162), [halomod](https://halomod.readthedocs.io/en/latest/_autosummary/bias/halomod.bias.Tinker10.html) | ABSTRACT, two agreeing copies |
| Collapse barrier | 0.5 ± 0.5 | [Paranjape, Sheth & Desjacques 2013](https://archive-ouverte.unige.ch/unige:35138), [Castorina+ 2016](https://arxiv.org/abs/1611.03619) | form ABSTRACT, numbers PRIOR |
| Falling onto haloes | shell u ends at r200 (1 + 7.5 (u - 1)) | spherical collapse | DERIVED |
| Small haloes keep to threads | finest octave left out of their pull | Coles, Melott & Shandarin 1993 | PRIOR |
| What falls in, and when | 0.0104, -1.995, 9.72e-3, 0.263 | [Fakhouri, Ma & Boylan-Kolchin 2010](https://arxiv.org/abs/1001.2304) | mean growth 46 Msun/yr ABSTRACT, rest PRIOR; in the census |
| Sinking time | 0.216, 1.3, 1.9 | Boylan-Kolchin, Ma & Quataert 2008 | PRIOR; in the census |
| Stars of a halo, type, gas, dust, black hole | census record | `galaxy-census.md` | see there |
| Hydrogen on the way | 0.0036, 0.0017, 0.0012, 0.00093 | Madau 1995 | PRIOR |
| Dust temperature | 32.9 + 4.6 (z - 2) K | Schreiber+ 2018 | PRIOR |
| Radio, 1.4 GHz | sfr = 6.35e-29 L | Murphy+ 2011 | PRIOR |
| X-rays, 2 to 10 keV | 9.05e28 M + 1.62e39 sfr | Lehmer+ 2010 | PRIOR |

**Read for comparison:** satellites, morphology and environment: [Yang+ 2009](https://arxiv.org/abs/0808.0539), [Dressler and later, Goto+ 2003](https://arxiv.org/abs/astro-ph/0312043), [Galaxy Zoo](https://arxiv.org/abs/0805.2612), [Peng+ 2010](https://arxiv.org/abs/1003.4747), [Moster+ 2013](https://arxiv.org/abs/1205.5807). Numbers: [Wright+ 2017](https://arxiv.org/abs/1705.04074), [Baldry+ 2012](https://arxiv.org/abs/1111.5707), [Kelvin+ 2014](https://arxiv.org/abs/1407.7555), [Loveday+ 2012](https://arxiv.org/abs/1111.0166), [Driver+ 2016](https://arxiv.org/abs/1605.01523), [Strauss+ 2002](https://arxiv.org/abs/astro-ph/0206225). Clustering: [Zehavi+ 2011](https://arxiv.org/abs/1005.2413). Pairs: [Robotham+ 2014](https://arxiv.org/abs/1408.1476), [Mundy+ 2017](https://arxiv.org/abs/1705.07986), [Casteels+ 2014](https://clok.uclan.ac.uk/14564/1/14564_MNRAS-2014-Casteels-1157-69.pdf). Compact groups: [McConnachie+ 2009](https://arxiv.org/abs/0812.1580). Groups like ours: [Zhai+ 2020](https://arxiv.org/abs/2001.09589).

**How others stream a universe** (all ABSTRACT): [Gaia Sky](https://vcg.iwr.uni-heidelberg.de/static/publications/Sagrista2019gaiaSky.pdf) keeps an octree by brightness, opens a node by its angle on the screen, and drops the ones unseen longest; the same idea here, with a proven bound of light in place of an angle. OpenSpace moves the origin to the camera; here cells and offsets do that. Light cones from simulations ([HOLCon](https://arxiv.org/abs/2512.13801), [1510.06665](https://arxiv.org/abs/1510.06665), [MICE](https://arxiv.org/abs/1411.3286)) interpolate between saved boxes and repeat them; nothing repeats here. For SpaceEngine I found no description of how galaxies are placed.

**Held-out galaxies:** none used. The surveys above count galaxies by the ten thousand and were compared, not fitted; a few held-out ones are surely among SDSS's and GAMA's.

## 5. Checks

Box of 256 × 256 × 384 Mpc, 2.3 million galaxies, unless said. Scripts: `check_people.py`, `check_clustering.py`, `counts.ts`, `plots.py`.

| Check | Here | Published | |
|---|---|---|---|
| Halo numbers at z = 0, 0.5, 1, worked back from today's | 0.96 to 1.07 below 10^12.8 | 1 (Sheth & Tormen) | good |
| the same at z = 2 | 0.98 to 1.07 below 10¹²; 1.2 to 1.4 above | 1 | fair |
| Clustering, M_r - 5 log h < -19.5, 0.3 to 20 Mpc | 0.88 to 1.15 of the power law | r0 5.2 / h, slope 1.88 (PRIOR) | good |
| the same, < -20.8 | 0.91 to 1.34 | 5.98 / h, 1.96 (ABSTRACT) | good |
| the same inside 0.2 Mpc | 0.5 to 0.75 | | low |
| Mass in E : S0 : spirals : rest | 34 : 26 : 33 : 7 | 34 : 37 : 24 : 5, with Sa counted as S0 (Kelvin+ 2014) | good |
| E and S0 among large galaxies, thinnest to densest tenth | 0.35 to 0.91 | rises steadily (Dressler 1980; Goto+ 2003) | shape right |
| Spirals, the same | 0.62 to 0.07 | falls steadily | shape right |
| Satellites over 10¹⁰ Suns in haloes of 10^13, 10^14, 10^14.5 | 0.65, 7.6, 21 | no table could be read | unchecked |
| Satellite share at 10^9.25, 10^10.25, 10^11 | 0.28, 0.25, 0.21 | 0.37, 0.30, 0.17 (PRIOR) | too flat |
| Nearest galaxy over 10^10.4 to a Milky Way halo | median 4.0 Mpc; 2.5 % at 0.5 to 1 Mpc | rare: under 2 % of such pairs are isolated as ours is (Zhai+ 2020) | plausible |
| Close pairs, 1:3, 20 kpc/h, z = 0, 0.5, 1, 2 | 1.3, 3.0, 3.2, 3.5 % | 2.1, 3.9, 6.1, 11 % (law of Robotham+ 2014, carried on past its data; [Mundy+ 2017](https://arxiv.org/abs/1705.07986) find a slower rise) | low, more so early |
| Quiet share at 10^10.5 and 10^11, z = 0, 0.5, 1, 2 | 0.53, 0.38, 0.31, 0.08 and 0.86, 0.69, 0.54, 0.15 | falls with redshift; no table could be read | shape right |
| Joining 1:4 or more within 1 Gyr | 2.1 % today, 4 % at z = 2 | merging now 1.3 to 2 % (Casteels+ 2014) | good |
| Compact groups | 0.13 % of galaxies | 0.9 % seen on the sky, chance ones included (McConnachie+ 2009) | low |
| Star formation, log Suns/yr/Mpc³, z = 0, 0.5, 1, 2 | -2.06, -1.58, -1.37, -1.20 | about -2.0, -1.5, -1.2, -1.0 (PRIOR) | slightly low |
| **Mass function** over Wright+ 2017 | 1.2 at 10⁹, **0.6 at 10^10.75, 2 at 10^11.4, 12 at 10^11.6** | 1 | from the census |
| **Light function** at M_r = -21 and -22 | **0.4** | 1 (Blanton+ 2003, PRIOR) | from the census |
| **Counts**, r < 17.77 per square degree | **55** | about 90 (Strauss+ 2002, ABSTRACT) | 0.6 |
| **Counts**, magnitude 23 to 27, 27 to 30 | **0.5 to 0.6, 0.3 to 0.4** | Hubble F606W | misses the 1.3 asked for |

**Why too few bright galaxies: for the owners of the census and of the march.** The number of haloes is right to 3 %. In the record a star-forming galaxy of 3×10¹⁰ Suns has 2.9 Suns of mass for each Sun of r light, where colours of real ones give about 1.3 (PRIOR); at 10¹¹ it has 5. Half of that is dust: 0.73 mag in r at 3×10¹⁰, 1.0 at 10¹¹. The record takes the depth at the *centre* of the disc for the whole disc (`through(tau)` with 1.7 times the central depth), while most stars lie where the dust is a quarter as deep. A mean over the disc would give about 0.35 mag (DERIVED). I did not change it: the sprite and the marched disc were made to agree with it, so it must change in both at once. Faint counts are low for the reason the census gives itself: dwarfs form stars too slowly at z = 1 to 4.

**Tests** (23, about 60 s; one more in `galaxy-census.test.ts`): the Python's field within 0.002 of the rms and pull within 0.02 Mpc; its haloes, 95 in 100 in the same cell and born within 0.3 %; one galaxy the same **to the last bit** by cone, radius and address; the same whatever order tiles are made in, across a corner of eight tiles, from one worker or three, and from a saved file; nothing over the cut missed against a full scan; a small move gives what a new walk gives; no jump on falling in; a galaxy stays listed while any of its light is in view; finite light at every epoch; listed plus mean light does not depend on the cut (0.1 %).

The web and names use only + - * / and WebAssembly. **The census record still uses `Math.exp` and its kin**, whose last bit a browser may choose. So light can differ in the last bit between engines; places and names cannot, except where a halo's direction or orbit is drawn.

## 6. Cost

MEASURED by `time.ts`, one core of a 2.1 GHz server chip, Node 22, nothing else running. A laptop core should be faster; I have not measured one.

| Question | Nothing held | Haloes held, no light yet | A jump of 0.8 Mpc | A small move |
|---|---|---|---|---|
| Cone 40 degrees, r < 11 (14 galaxies) | 24 s, 75 tiles | 58 ms | 20 ms | 0.04 ms |
| r < 12 (79) | 32 s, 104 tiles | 99 ms | 28 ms | 0.2 ms |
| r < 13 (233) | 64 s, 208 tiles | 265 ms | 67 ms | 0.3 ms |

| Other questions | |
|---|---|
| One new tile of level 9, parents held | 0.25 s, 4 a second (the first port took 1.3 s) |
| Radius 10 Mpc, haloes over 10¹¹ | 3.4 s with nothing held, 2.7 ms again |
| Radius 3 Mpc with all dwarfs, web held | 1.0 s |
| Record of a galaxy, central or satellite | 0.03 to 0.04 ms |
| Partner; name to address among held tiles | 1 ms; 1.3 ms |
| Pick a big barred galaxy | 8.6 s, nearly all web |
| Mean light | 2.6 s the first time, then 60 ms a cut |
| Held between questions | 28 to 40 MB, under two limits you can set (30 MB of fields, 26 MB of haloes and light) |
| Work space while tiles are made, given back after each question | about 60 MB (DERIVED from the sizes) |
| Saved tiles | 12 MB for the cone to r < 13 |

**Not measured:** a first sky of 100,000 galaxies, which section 15 asks for. From the growth above it needs thousands of tiles, some tens of minutes on one core, plus about 4 s of records. In the flight to first light, at 90 Mpc from home and 1.6 Mpc a frame, every frame needed some 50 new tiles.

**What this means.** The aim was a cold view under 100 ms, a few ms after a small move, 64 MB held. Moving is well inside. Memory is inside between questions, and over it while tiles are being made. **Cold is missed by a factor of some 250 to 650** when the web itself is new. With the haloes held it is met to r < 12 and missed at r < 13. What to do about it, in order:
1. Save tiles for home, for every named scene and for planned flights (`save`, `load`).
2. Ask ahead (`ahead`), and show coarse levels first: clusters and giants come from few tiles.
3. Four workers: nearly four times.
4. The noise is a third of a tile, and neighbours make much of it twice. Tiles made in blocks of eight would save more than half. Not done.

**Small changes outside `src/universe/`,** both in `universe/census/galaxy.ts`: an arrival carries its number (`slot`), and `arrivalAt` works out one arrival without listing the rest. No record changes. Nothing in the renderer, the shaders or the deep field was touched.

## 7. Scenes

`src/universe/scenes.json`: names, addresses and camera frames, found by `scenes.ts` from the seed.

| Scene | What the search found |
|---|---|
| group | Two spirals of 6.0 and 2.5×10¹⁰ Suns, 789 kpc apart, 75 companions within 1.5 Mpc |
| field | A spiral with no other large galaxy within 4 Mpc |
| cluster | 10^14.75 Suns; 39 large members within 2 Mpc, 82 % elliptical or lenticular, one giant |
| compact-group | Four large galaxies within 110 kpc of the middle one |
| merger | Two galaxies 12 kpc apart, 0.73 to 1, joining in 0.1 Gyr |
| wall | Squeezed to a fifth on one axis, stretched on the other two |
| void | 7 % of the mean density; nearest large galaxy 9.4 Mpc |
| z2, z8 | A clumpy disc making 56 Suns a year; a clumpy dwarf of 0.6 kpc making 6 |
| dark-ages, first-light | Places on the way with no galaxy: z = 40 and 700 |
| path | 17 frames from beside the group's larger spiral to just before the wall, one line: distance grows by one factor in equal times, then the gap to the wall closes the same way |

## 8. Not done

- The mean light is even across the sky; `density` must be multiplied in by the renderer, and it is smoothed over 4 Mpc.
- Directions of falling in are drawn evenly. In nature things arrive along threads, and discs line up with them. Neither is here.
- Clouds of satellites do not know the shape of their halo. Splashed-out satellites are missing.
- Gas between galaxies, bubbles and first light stay in Python.
- The tilt law for `seen` that section 15 asks of the census. Light is still the mean over all directions.
- The Milky Way and its real neighbours as edits.
- Bands beyond the eight are single numbers with laws from memory, not tested against counts.
- No timing in a browser: all in Node 22.

- Nothing is listed before redshift 19.9, where the census's history begins.
- The end of the flight is a plain glow of the right colour, not the layer of `cloud/cmb`.

**The flights.** No flash in either: no change over 5 % that turns back. The largest change in one frame is 7 % in the group. In the flight to first light the sky dims from grey to black within half a second near redshift 10, and the red glow comes up in about a second: faster than the 2 % a frame of section 5.2, though each goes one way only.

## 9. What still gives it away

1. Too few bright blue spirals, too many red giants (section 5).
2. Threads are softer than in real surveys: small haloes are strewn over 1 to 2 Mpc across them.
3. Close up, a sprite is a glow. It is meant for galaxies under about 8 pixels.
4. Pictures stop at magnitude 13 to 14, so the faint carpet of a real deep photograph is missing. The catalogue can list it; the tiles take too long to make here.
5. Companions of a large galaxy have no common plane or stream.
6. Around z = 2, haloes to come lie in round shells about their future host, where real young clusters are threads.

## 10. Downloads to ask for

- Access to `arxiv.org`, to check the numbers marked PRIOR. First: the barrier's beta, Zehavi+ 2011 table 8, Yang+ 2009 table 4.
- A small public halo catalogue with trees, to test families directly.
