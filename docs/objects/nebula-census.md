# Nebula census: the right nebulae, in the right numbers, sizes and places

23 Dec 2026, second pass (`cloud/nebula-census-2`). Tags: **ABS** abstract or a search tool's extract of the paper, not opened by us; **P** memory, unchecked; **D** derived; **A** assumed; **M** measured on our own scenes. **Nothing here is READ**: arXiv, ADS, VizieR and the journals are closed to this machine, so every published number should be checked once they open. No held-out galaxy, and no fit made on one, was used. The Milky Way, M31, M33, LMC and SMC are the only checks.

## 1. The owner's question, answered

**Is the spread of nebulae right now?** In numbers, mostly: 7,900-8,600 regions in the Milky Way (about 8,400 with candidates), 3,400-3,500 in M31 (3,691), 204 Wolf-Rayet stars in M33 (206), 180-215 remnants there (217). In place, much better than before: births come in bursts, sit in complexes along the arms, and age downstream of them. **Three things are still wrong:** the brightest region of the LMC is usually 3-4 times too faint, that of M31 is now about 4 times too bright, and large regions are too few.

**What this pass found and changed.**
1. *Black squares and the infinite H-alpha label.* One cause: 32-bit floats. Starlight was multiplied by 3.83e33 before it was divided by 1e36, so any pixel above about 9e4 Lsun became infinite, and the glare filter spread it over a square. The label did the same with 4e38. The last commits of the first pass had changed both lines, but nothing guarded them. Now a light that is not finite is refused at every step, and tests hold the cause.
2. *Starlight edge-on, clusters at 45 degrees.* Rays started on a flat sheet through the centre and not where they meet the disc, so off the middle they missed it. Also fixed in the first pass's last commit, but four of its six galaxy pictures were older. This pass found three more faults of the same kind: rays now start on the warped mid-plane; old stars no longer follow the ripples of the young gas (they showed as bands); old groups of young stars were drawn as balls up to 150 pc thick and are now flat.
3. *White starlight, yellow veil.* The exposure was set on the wrong level. The total of diffuse light was right (0.35-0.45 of H-alpha), its place was not: an even sheet over the disc. It now lies within some hundred pc of the regions that lost it (light ~ exp(-d / 350 pc) [A]) and follows the gas. The yellow came from [S II] drawn red and as strong as in the Milky Way at every metallicity.
4. *Brightest regions, Wolf-Rayet stars*: section 4.
5. *Confetti.* Two causes. Complexes were born independently of each other. And they drifted off their birthplaces at about 150-200 km/s: a speed without units was read as if per 20 Myr. The right speed at 6 kpc of the grand spiral is 83 km/s, near its corotation nil.

A sixth fault turned up in the curves: regions *shrank* with age, since the cloud round them never went away. Now it does.

## 2. Law, source, before, after

Ours were blurred and cut as each survey was: regions whose outlines touch count as one, with its luminosity limit and an emission measure above 20 [A]. *First* is `cloud/nebula-census` seen in the same way. Ranges: 2-3 seeds; "of 12" is the median and range of 12 seeds.

| Quantity | Measured, source | First pass | Now | Verdict |
|---|---|---|---|---|
| Regions, Milky Way | 2,210 known, 8,400 with candidates (WISE ABS) | 11,100-11,400 | 7,880-8,640 | right |
| Regions, M31, L > 1e34 | 3,691 (Azimlu 2011 ABS) | 5,680-5,740 | 3,390-3,520 | right, no dust applied |
| Regions, M33 | 2,338 incomplete; 9,190 (ABS) | 4,820-5,060 | 3,600-4,020 | between |
| Slope, Milky Way | 1.75 +- 0.01 (ABS) | 1.63 | 1.61 | near |
| Slope, LMC; SMC | 1.75 +- 0.15; 1.88 +- 0.09 (ABS) | 1.97; 1.9-2.0 | 1.9-2.0; 2.0-2.1 | 0.2 steep |
| Slope, M31; M33 | 2.52 +- 0.07; 2.40 +- 0.15 (ABS) | 1.88; 1.84 | 1.85; 1.85 | **too flat, unchanged** |
| Brightest 370 pc, LMC, log erg/s | 39.71 (30 Doradus, ABS) | 38.99 (38.7-39.25) of 12 | 39.14 (38.9-39.5) of 12 | **low; 2 seeds of 12 above 39.5** |
| Brightest 370 pc, M33 | 39.5-39.6 (NGC 604, ABS) | 39.35 (39.0-39.6) of 12 | 39.45 (39.2-40.0) of 12 | right |
| Brightest region, M31 | 38.34, not freed of dust (ABS) | 38.5 | 38.97 (38.6-39.5) of 12 | **worse: 2-4 times high after dust** |
| Wolf-Rayet stars, M33 | 206 (ABS) | 173 of 12 | 204 (129-305) of 12 | right |
| ... LMC | 154 (ABS) | 77 of 12 | 82 (38-163) of 12 | **low**, inside the range |
| ... SMC; M31 | 12; 154+ (P) | 15; 196 | 15; 204 | near |
| Diffuse share, M31; M33 | 0.40; 0.35-0.45 (ABS) | 0.40; 0.35 | 0.43-0.47; 0.38 | near |
| Size e-fold, M33 | 32 +- 1 pc (ABS) | 15-18 | 15-17 | **half, unchanged** |
| n_e with size | D^-0.7 to D^-1.3 (ABS) | M33 +0.2, others -0.6 to -1.0 | M33 -0.4, others -0.8 to -1.0 | better; value 2-5 low above 40 pc |
| Pairs: dimension D at 60-500 pc, M33 | 1.48 +- 0.08, 617 bright regions (Sanchez+2010 ABS) | 1.20 | 1.28 | 0.2 low |
| ... SMC, LMC, M33, M31, young stars | 1.8, 1.6, 1.4, 1.0 (Odekon 2008, SECONDHAND) | 1.0, 1.15, 1.2, 0.7 | 1.26, 1.25, 1.28, 0.88 | right order for M31; dwarfs too clumped |
| Age difference of LMC births with distance | 3.3 S^0.33 Myr (Efremov & Elmegreen 1998 ABS) | none | 16 -> 20 Myr from 20 pc to 1 kpc | **right sense, too weak** |
| Height, Milky Way | 30 pc (ABS) | 38 | 38-41 | near |
| Remnants, M33; M31; LMC | 217, 44 pc; 156, 48 pc; 59, 39 pc (ABS, P) | 205; 200; 78 | 179-214, 42 pc; 201-216, 49 pc; 70-80, 40 pc | right |
| Clouds without stars | M33 0.32, LMC 0.23 (ABS) | 0.28 | 0.28 | right (built in) |
| Holes over 100 pc, M31 | 141 (P) | 1,190 | 1,220 | **8 times high, untouched** |

Not touched, so as in the first pass: planetary nebulae (LMC 1,107 against 740 at 80 %), Type Ia rates, bubbles' laws.

**How the census changes with a galaxy** (`curves-evolution.png`, `ages.png`) [M]. *Age*, 3.3e10 Msun of gas turning into stars over 5 Gyr: from 4 to 13 Gyr star formation falls from 4.9 to 0.8 Msun/yr, regions from 28,800 to 6,300, optical remnants from 2,070 to 370, the brightest 370 pc by 2.3 times only, while planetary nebulae grow from 7,500 to 12,500 and Type Ia from a tenth of core collapses to a quarter. *Gas share*, 0.03 to 0.6 at the same stars: regions 1,900 to 41,800, brightest 1.3e39 to 2.2e40 erg/s; planetary nebulae do not care. *Size*, 0.5 to 2 times, same rate: numbers stay, the brightest falls by half, since thin star formation makes only small clusters. *Mass*, 1e8 to 1e11 Msun: 160 to 15,200 regions, and seeds of the smallest differ by several times. Median sizes hardly move (12-15 pc) in any row: nothing published was found to check that.

## 3. The chain

`makers/galaxy/physics/nebular/chain.ts` holds the laws, `bunch.ts` the bursts, `census.ts` the draw. Everything follows from the galaxy's record, its seed and the time.

| Step | Law | Basis |
|---|---|---|
| Star formation -> complexes | one per slot every 72 Myr, dN/dm ~ m^-2 from 100 Msun, as ranks of a Poisson process, so that small edits never add or remove one | Rice 2016 ABS (-1.6 to -2.2); lower end A |
| Upper mass | clusters 5.7e3 Msun x (star formation per kpc^2 there and then / 1.5e-3)^1.1, bursts included; complexes ten times that | power ABS (Johnson 2017, Wainer 2022); constant set on M31 and M33 |
| Clouds | stars / (what 14 Myr of the depletion time leaves), at most 1.5e6-1e7 Msun; 100 Msun/pc^2 | Corbelli 2017, Rice 2016 ABS |
| Bursts | ln(rate) is a sum of five octaves of a random field, 1,024 to 64 pc, variance 0.55 each, each lasting 3.3 S^0.33 Myr. A slot is born where round its site the field is high at its own time, and its mass goes with the field's mean there | sizes, strength A within Odekon 2008; times ABS |
| Place | follows H2; spread 0.34 kpc across an arm at the Sun's radius; half the height of the gas; then a dense clump of the dust field; never inside a hole an older complex has blown, but on its wall | Reid 2019 P; Anderson 2019 ABS; wall A |
| Drift | with the rotation curve against the pattern, once the cloud lets go | D |
| Clusters | m^-2 from 50 Msun, formed over one crossing time of the cloud, ever faster (stars ~ t^2) | ABS; Lee 2016 P |
| Stars | each above 8 Msun drawn from Kroupa's function; the count is Poisson | D |
| Light | table by mass (Martins 2005 P), falling tenfold over the last 0.7 of a life | A; gives 1.3 times Kennicutt & Evans |
| Size | warm gas, light and winds push until the cloud's pressure holds; the cloud wears away from 3 to 10 Myr, and an old cluster lights ever thinner gas; past the edge the gas streams out. Fronts that touch become one, gone over until none is left | D; pressure profile A, set on n_e D = 630; cloud life ABS |
| Leak | 25 % at once, 75 % once open | A, set on the diffuse share |
| Later | explosions where and when those stars die; Wolf-Rayet stars from 18, 23, 37 Msun at the metals of the Milky Way, LMC, SMC, for up to 0.45 Myr; holes from the same clusters | Shenar 2020 ABS; time A, counts are the test |
| Type Ia | 1.3e-3 per Msun, t^-1.1, over the galaxy's history | Maoz & Graur 2017 ABS |

**Totals.** Stars formed match the galaxy's rate within 1-5 % in large galaxies and 20 % in the SMC, whose few heaviest complexes decide. Light is brought to the galaxy's own H-alpha by one factor for all regions (0.7-0.9 before dust, given as `scale`). Regions, leak and remainder add up to it; a test checks this.

**Memory.** A region is about 16 numbers (64 bytes packed), so 12,000 cost 0.8 MB. In our code they are JavaScript objects, several times that. No grids. The march holds the 4,096 brightest (112 bytes of table each, 16 more than before); fainter ones, 1-10 % of the light, stay in the smooth young layer. That choice does not depend on the camera, so nothing changes as it moves.

**Cost** [M, this machine, one core]: the full census of the grand spiral takes 2.7 s against 1.1 s in the first pass, its first 1,134 slots 0.5 s as before, the whole scene about 5 s against 3.6 s. **This is a loss**, all of it the burst field: 12 tries of two octaves for each slot, 8 of three for each that is kept. One unit test that builds many scenes (`splat.test.ts`, true-colour) now takes 54 s of its 60 s limit. Typed arrays or a worker would win it back. Per pixel nothing new.

**Edits.** A slot's birth time never depends on its place, and its place is a steep mean of its tries, not the best one; so a small edit moves regions smoothly and none comes or goes (`ism-continuity.test.ts`). The pattern repeats after 72 Myr, as every slot does.

## 4. Fault 4 taken apart: why the brightest regions were too faint

`giants.ts` follows the brightest complex from its stars to the survey. Of the suspects:
- **Cluster mass function and its cut-off: not the main fault.** The LMC's heaviest living complex has about 1.5e5 Msun, enough for 39.4-39.6 if all its stars were young at once.
- **Births in time: a fault.** They were spread evenly over up to 10 Myr, which costs a factor of 2-3 of the peak. They now quicken.
- **Births in space and time: a fault.** Without bursts the neighbourhood's rate was always the mean, and so was the cut-off. This gives the LMC its gain of 0.15 dex in the median and 0.3 at the top.
- **Escape of ionising light: small,** 0.1-0.15 dex.
- **How it was measured: a large part, for M33 all of it.** NGC 604 and 30 Doradus are quoted for some 370-400 pc; we compared single fronts. In one aperture the first pass's M33 was only 0.2 low.
- **What is left in the LMC is its input.** Wolf-Rayet stars are half the measured count there for the same reason, not for their law. Its record holds the mean rate of 5 Gyr, 0.2 Msun/yr, and the scene's activity setting takes 15 % off that. Both H-alpha and Wolf-Rayet stars say that it forms about 1.5 times more today: 154 Wolf-Rayet stars against M33's 206 is a ratio of 0.75, our rates give 0.45. Raising it for this galaxy alone would be tuning, so it stands. 30 Doradus is then a burst that 2 of our 12 LMCs have.

## 4b. Other gaps and their causes

- **M31's brightest region got worse.** Bursts lift the cut-off everywhere, and M31's thin disc has more room for rare ones. A stronger answer to thin star formation, or shear that tears patches apart in M31 but not in the LMC, would part them. Not tried.
- **Bright end too flat in M31 and M33.** As before: ours bends at the light of the brightest single star (2e37 erg/s), M31's at 4e36.
- **Too few large regions; density low.** Surveys draw outlines round faint skirts and shells; ours stop where the cluster's photons do.
- **Clumping: too strong below 100 pc, too weak in time.** One heavy complex gives many separate regions, which drags D down, most of all in the dwarfs. And pairs born together by chance of place, at any time, blur the age difference.
- **M31's gas map has no ring at 10 kpc**, so its regions fill the middle. That map is outside this job.
- **Holes** are listed whole; HI maps see only clear ones.
- **The same speed without units** is still read as 20 Myr in `star-clusters.ts` (two fall-back paths), `camera-starfield.ts` and `hii-nebulae.ts` when a scene has no potential table. Not touched: they are not used once a census is there.

## 5. The ten corrections of `nebula-physics.md`

| # | State |
|---|---|
| 1 threads of pulsar nebulae | **Not done.** Needs gas at several radii per direction, a new map layout: a job of its own |
| 2 which sides shine | Done: directions light up near their own cooling age. The turn-over is weaker than in the runs (-0.2 to -0.3, not -0.7) |
| 3 shock [O III] | Done, CPU and shader |
| 4 wind bubbles by age | Done: radius, holes and clumping follow the star's time in its phase |
| 5 layers of planetary nebulae | Done: median [N II] over [O III] radius 1.00 -> 1.10 |
| 6 one star temperature | Done: it sets He II, [O III] and layers together |
| 7 bipolar lobes | Done: power 0.47, milder contrasts, both twins |
| 8 [O III] edge by star | Done for the layers. Each region's total still uses the shared colour, so an old region is redder at its centre but not in sum |
| 9 pulsar nebula radius | Done, 1.7 pc |
| 10 fronts and clumps | Done: strength follows age |

## 6. What we must build

| Piece | Exists | Missing | Inputs | Memory | Cost | Distance | Cheapest / better |
|---|---|---|---|---|---|---|---|
| Regions chosen by the camera | fixed 4,096 (`hii-clusters.ts` `hiiClusters`) | swap by apparent size, groups for the rest, as `pn-gpu.ts` | census | +0.4 MB | one sort per move | under 3 kpc | raise the limit to 1e47 near the eye / groups with no jump |
| A colour per region | shared palette | [O III] and [N II] totals by star, metals and age (`nebula.ts` has them) | census | 16 bytes each | 1 row read | all | two factors per region / full line set |
| Faster bursts | `bunch.ts`, wide octaves already a table (0.8 MB) | typed arrays, a worker | seed | - | 2-3 times less wanted | none | worker / typed arrays |
| Shells for holes | radii only | walls lit by the cluster inside, gas removed | census | 32 bytes each | one sheet per ray | under 10 kpc | ellipsoid cavity / swept front |
| Mergers | census works on each disc | interacting scenes carry no gas field, so the renderer still uses the old packets | tidal map | as now | as now | all | place drawn regions through the map |
| Pulsar threads | - | row 1 above | - | 7 numbers per direction | - | near | - |
| Faster draw | 0.4-3 s | worker or typed arrays | - | - | - | - | - |

Order: faster draw and bursts, colour per region, camera choice, hole shells, mergers.

## 7. Pictures and how they were made

`tools/objects/nebula-census/render.cpp` marches the scene's own gas field on the CPU; `picture.py` develops it: linear light, a telescope's blur and glare, a film curve, no survey stretch. One exposure for both tilts of a galaxy. It is not the renderer: single scattering is left out, remnants are modulated rings.

Five rounds (`2-round-*.png` in the images branch). 1: right tilt; green cast, white dots, brown stars. 2: H-alpha rose, stars of 0.1-1 Gyr by the star formation rate, groups as single stars; bands at 45 degrees. 3: bands gone; grain like noise, hard outlines from the film curve. 4: inner structure visible; the curves beside it showed the drift and the shrinking. 5: both fixed; lumpy outer arm, fixed for the final set.

**What still gives them away:** giants are clusters of blobs, not webs of loops with cavities; nearly all fronts are drawn out along the same shear direction; dust lanes along the arms are weak; most regions show an [O III] core, while real spirals of solar metals are redder; seen whole, regions are white dots; galaxies of the same seed share their gas pattern (M33 and the LMC look like sisters). Next: shells round older clusters, a colour per region, fronts with folds.

**Tests.** `python -m unittest discover -s tools/objects/nebula-census` holds the picture faults: finite light, the label, one view for stars, gas and clusters, flat young groups. Run on the old renderer, its three view tests fail. `nebula-census.test.ts` holds the bursts, the drift and the ageing of regions. Nine tests of other code (golden copies in `abi-v2`, `galaxy-scene` and `ism-continuity`, two of `splat`) failed before this job and still do.

## 8. Drawing research

arXiv being closed, the 15 full readings that `LOOK.md` asks for were again **not** possible. Work went into the causes and the counts.

## 9. Sources (all ABS)

Regions: WISE 1312.6202; Mascoop 2102.09033; Anderson 2019 1812.02244; Azimlu 1108.4044; Wyder 1997 PASP 109, 927; Hodge 1999 PASP 111, 685; Cardwell 2000; Pellegrini 1202.3334; GLOSTAR 2407.05770; Oey & Clarke astro-ph/9712157; Murray & Rahman 0906.1026. Clusters and clouds: Johnson 1703.10312; Wainer 2201.04161; Rice 1602.02791; Miville-Deschenes 2017; Corbelli 1703.09183; Kawamura 0908.1168. Remnants and stars: Long 2018; Bozzetto 1703.02676; Maoz & Graur 1703.04540; Neugent & Massey 1908.06238. Planetary nebulae: Buzzoni astro-ph/0602458; Local Group table of 2015. Clustering: Sanchez 1007.3621; Odekon 0804.4607; Efremov & Elmegreen astro-ph/9805259; Bastian 0912.1745. Wolf-Rayet limits: Shenar 2001.04476; Neugent 1807.01209. NGC 604: 2510.03144. LMC rate: 0709.1990, Harris & Zaritsky 0908.1422. Shells: the Magellanic review (S1743921307001263).

**Downloads to ask for** (small tables): VizieR J/AJ/142/139 (M31), J/PASP/111/685 (M33), J/ApJ/755/40 (LMC, SMC), J/ApJS/212/1 (Milky Way), J/ApJ/834/57 (clouds). With them the curves could be laid on real points instead of published slopes and totals.
