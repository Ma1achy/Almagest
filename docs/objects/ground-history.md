# Ground history: ground made by what happened to it

23 Dec 2026. Job `ground-history`. Code: `tools/objects/ground-history/`. Pictures: branch `cloud/ground-history-images`.

**What to know first**

- One chain serves every world: world -> conditions -> history -> ground state -> picture. The routine that draws reads the state only. A test checks that it imports no process and that no process file names a planet.
- A rock record says what the rock is made of and how strong, porous and soluble it is. Its cracks, pits, coats, scree and soil come from thirteen operators.
- One sandstone body with one seed gives eight clearly different places. Only the world record changes.
- The table that picked a land by name no longer picks anything. It gives a word for people to read (`names.ts`).
- **No paper and no photograph could be opened.** This session could search but not fetch. Every source below was read as a search summary, or is from memory. The side-by-side with real photographs is still owed.
- Nothing here has run on a graphics card. Costs are counts, or seconds on a shared 4-core machine.

**Labels.** SEARCH: read only as a search summary. PRIOR: memory. DERIVED: worked out or measured here. OURS: our own choice. Nothing is labelled READ, because nothing was read in full.

## 1. The interface

World -> conditions at a place -> history -> ground state -> picture. Import these; do not copy them.

`world`, `conditions`, `laws`, `state`, `stone`, `history`, `operators` and `minerals.ts` are in `src/makers/land/history`; the tools import them from there.

| Step | Call | File | Gives |
|---|---|---|---|
| World | `World`, `WORLDS`, `stands(w, T)`, `airDensity`, `airColumn` | `world.ts` | gravity, air, star, liquid, swings of temperature, wind, hits, age, life. Named worlds are presets; no process reads a name |
| Rock | `Stone`, `STONES` | `stone.ts` | what it is made of, strength, porosity, how it dissolves and decays, beds, sheets, melt. **Never cracks, pits, coats or stones** |
| Place | `Spot` | `conditions.ts` | what the land maps know: height, slope, hollow, walls above, drainage area, distance carried, sink, sand supply, waves, warm water |
| Conditions | `conditions(world, spot, grainDensity)` -> `Cond` | `conditions.ts` | temperature, rain, run-off, dryness, frost share, wind over its threshold, sand flow, flood depth, largest grain moved, grain that floats |
| Laws | one function each | `laws.ts` | numbers with their source beside them |
| History | `historyOf(world, stone, years)` -> `Episode[]` | `history.ts` | ordered list of `{ process, years, then? }`; `then` holds what was different about the world at that time |
| Working through | `live(world, stone, spot, episodes, palette)` -> `Ground` | `history.ts` | the ground state at one place |
| Operators | `OPS[process](state, step)` | `operators.ts` | one for each process; leaves the state untouched when its means are missing |
| Ground state | `NAMES`, `G`, `get`, `set` | `state.ts` | a row of plain numbers, below |
| Page | `makePage(body, n, cell, x, y)` -> `Page` | `page.ts` | worn heights, and the state as maps of a quarter of the size each way |
| Reading | `heightAt(page, x, y)`, `coverAt(page, x, y)`, `stateAt(page, x, y, row)` | `page.ts` | smooth reads; states blend, so kinds have no borders |
| Picture | `ground(row, body(stone, seed), site, out)` | `ground.ts` | height above the page, colour, gloss at any pixel size. Reads the row and the rock only |

**Ground state** (lengths marked log2 are kept as powers of two)

| Group | Numbers |
|---|---|
| Loose cover | `cover` depth m, `grain` log2 m, `sort` spread, `rnd` roundness, `fine` share of silt and clay, `damp`, `cr cg cb` colour |
| Stones | `stones` share of ground, `stoneL` largest (log2 m), `stoneR` roundness, `stoneCut` planed by wind, `sunk` buried share, `er eg eb` colour |
| Cracks of the cover | `plate` width (log2 m), `plateD` depth, `plateO` opening, `plateE` raised rim, `plateF` stones in the rims, `plateHex` pattern, `plateOn` strength |
| Break of the rock | `block` spacing (log2 m), `open`, `step` how far blocks stand out, `hex` columns, `worn` corner radius, `flakeT` `flake` sheets, `shell` glass chips |
| Holes | `pit` (log2 m) `pitA` share `pitBed` along beds; `bub` `bubA` gas bubbles |
| Wind | `flute`, `polish`, `wx wy` direction, `rip ripH` ripples, `rip2 rip2H` large ripples of thin air |
| Skins | `rust`, `varn`, `dust` with `dr dg db`, `lime`, `salt`, `frost`, `glass`, `rope`, `rind`, `bleach` |
| Life | `mat` with `mr mg mb`, `lichen`, `turf` |
| No air | `pock`, `pockMin`, `ripe` |
| Built by water | `terrace`, `rill` |
| Thaw | `melt`: how far lying snow or bare ice has thawed |

**For sister jobs**

| Job | Take | Give |
|---|---|---|
| ground-close | the stones, cover, crack and skin groups as the input of your shapes | better shapes behind `ground()`; keep its arguments |
| rivers-lakes | `Cond.q`, `depth`, `moves`, `floats` and the operator `run` | `Spot.area`, `km`, `sink`, water level |
| ocean-2 | `Spot.surf`, the operator `salts` | wave strength along the coast |
| plant-kinds, living-ground | `turf`, `lichen`, `mat` shares, `cover`, `fine`, `damp`, `Cond.moist` and `T` | cover shares back into `turf`; it shields ground from wind and run-off |

To add a process: write one operator, add its name to `Process` and to the order in `historyOf`, and add a test that it leaves nothing without its means.

## 2. Audit: what was typed in by hand

From `makers/land/land-kinds/matter.ts`, `biomes.ts`, `tiles.ts`, the lands, and `terrain/`.

| Property | Where it was set | Process that should make it | Now |
|---|---|---|---|
| Joint width, opening, step (`crack` L, open, step) | each of 13 rock records | burial and lifting, frost, cooling, solution | bed thickness x 1.1, then frost, cooling and solution change it |
| Columns (`crack.kind` = column, L 1.3) | dolerite record | cooling rate | 0.3 x diffusivity / front speed |
| Curved chips (`shell`) | obsidian record | melt that set before crystals could grow | depth of glass against depth in the flow |
| Thin sheets (`slab`) | slate, shale, sinter records | cleavage; daily heating; frost | cleavage is a rock property; heating and frost add flakes |
| Pits (`pits` L, deep, share) | sandstone, limestone, redbed, travertine | salt in porous rock; solution | from salts, porosity, dryness and time; along weak beds and in shelter |
| Gas bubbles | basalt record | gas and pressure | gas law at the depth and air pressure |
| Rust, dark, lichen | every record, 0 to 1.6 | decay, varnish, life | decay depth and iron; varnish growth less wear; moisture and warmth |
| Soil colour (`SOIL`, 12 mixtures) | by land | decay, leaching, dust, humus | rock minerals turned to clay and iron oxides by age and warmth, plus humus and dust |
| Stone size, cover, roundness (`rubble`, `Floor`) | by land | frost, heat, wind lag, floods, distance carried | each from its operator |
| Mud plate width, salt plate width | 0.24 m, 1.1 to 1.7 m | drying depth; brine rolls | 3 x drying depth; diffusion over evaporation |
| Ripple spacing | 0.105 m | hop length; drag in thin air | from wind, gravity and air density |
| Snow cups 0..1 | by land | thaw days | from crossings of the freezing point |
| Wetness | by land | supply against evaporation | from the conditions |
| Which land stands where (`biomes.ts`) | a table of 40 soft boxes | everything above | replaced; the table gives names only |
| Wall faces (`face.ts`: relief, massive, stain) | by scene | bed strength, run-off | not touched here; `ground.ts` draws its own faces |

**Already caused, and kept:** rivers, slopes, valley sediment, dunes and lava on the maps; mat colours from water temperature; crater counts from age; colour from minerals by the Kubelka-Munk law; roughness of fracture faces; biome climate (`takeUp`), now used only for names and for the stand-in trees.

## 3. The laws

All in `laws.ts`, each with its label beside it. "Stretched" says where we use a law outside the range it was measured in.

| Process | Law and numbers | Source | Stretched |
|---|---|---|---|
| Mud cracks | spacing = 3 x layer depth, for layers over about 2 mm. Another study finds plate area growing as depth to the 4/3 in thin films | Goehring and others 2010; Ma, Lowensohn, Burton 2019: SEARCH | used for ground ice, where the layer is the yearly cold wave |
| Rock joints | spacing 0.8 to 1.2 x bed thickness when saturated | Bai and Pollard 2000: SEARCH | massive rock without beds: 2.2 m, OURS |
| Salt plates | about 1 m to a few metres, set by brine rolls in the ground, not by crust thickness | Lasser, Nield, Goehring 2023: SEARCH | gravity left out of our form |
| Columns | front speed x width / diffusivity = 0.3 (field), 0.2 (starch) | Goehring and Morris 2008: SEARCH | none |
| Cooling front | conduction: width comes out as 0.3 of the depth below the cooled face; 6e-7 m/s when water gets in | DERIVED; PRIOR | - |
| Bubbles | gas law at total pressure, at most 0.65 | DERIVED; limit PRIOR | - |
| Frost cracking | time spent 3 to 8 K below freezing; strong rock cracks as cold as -15 C | Walder and Hallet 1985, Anderson 1998, Hallet 1991, Rempel 2016: SEARCH | other liquids: span scaled by freezing point |
| Heat stress | cube of the swing, counted by cycles | mechanism Delbo and others 2014: SEARCH; exponent and rate PRIOR | long days |
| Wind threshold | 0.111 sqrt(density ratio x g d + 3e-4 / (rho d)); impact over fluid threshold 0.8 Earth, 0.1 Mars, over 1 Venus and Titan | Shao and Lu 2000, Kok and others 2012: SEARCH | none. We get 0.24 m/s Earth, 1.6 Mars, 0.03 Venus |
| Wind wear | sand flow x grain energy / strength, set to 7.7 to 210 micron a year for Mars with much sand | NTRS record: SEARCH | dense air |
| Flood transport | Shields number 0.045; gravity cancels between drag and weight; thresholds alike on Earth, Mars, Titan | Burr and others 2006 and later work: SEARCH; 0.045 PRIOR | none |
| Rounding | saturating with distance; weak rock wears up to 100 times faster; water ice rounds in a few km | Attal and Lave 2009; Titan tumbler 2020, 2022: SEARCH; distances PRIOR | - |
| Fining downstream | exponential, 2 % a km; field rates are 10 to 100 times the wear in tumblers, so it is mostly sorting | Sternberg 1875 through 2021 studies: SEARCH; 2 % PRIOR | - |
| Soil depth | made at 53 m a million years bare, falling by e every 0.5 m; thin on crests | Heimsath and others 1997, 2000: SEARCH | - |
| Decay rate | activation energy 60 kJ/mol; run-off to the 0.65 | White and Blum 1995: SEARCH; power PRIOR | over 300 K, where one study warns it is too fast |
| Weathered rind | 0.08 to 0.34 mm a thousand years in the wet tropics; line then root of time | Guadeloupe studies, Sak and others 2004: SEARCH | - |
| Varnish | 0.6 to 2 micron a thousand years over long times, 12 to 40 when young | Liu and Broecker 2000: SEARCH | - |
| Salt holes | salt sits 4 to 20 times richer in back walls, near the drying front; rims stay dry | Bruthans group 2018, 2022: SEARCH; growth as root of time OURS | - |
| Broken airless soil | median depths 3 to 9 m on lunar plains; growth limits itself. Depth and age match poorly in the data | 2025 study; Quaide and Oberbeck 1975: SEARCH; power 0.6 OURS | - |
| Life of stones | 1.9, 4.6, 10.3, 22 million years for 10 g to 10 kg; half of stones over 2 m gone in 40 to 80 | Horz and others 1975, Basilevsky and others 2013: SEARCH | our fit gives 54 for 2 m |
| Smallest crater | a stone must outweigh the air it sweeps up | DERIVED | - |
| Stone pavement | grows on settling dust that lifts the stones | Wells and McFadden: SEARCH | our lag still works by loss of fines |
| Scree | rests near 35 degrees; largest stones roll furthest | talus studies: SEARCH | taken as free of gravity |
| Large ripples of thin air | grow with viscosity over density | Lapotre and others 2016: PRIOR | the constant is ours |

**How others make ground by process** (all SEARCH)

| Work | Method | What we take |
|---|---|---|
| Dorsey and others 1999, weathered stone | a thin volume along the surface; water carries minerals | skins kept apart from the body |
| Beardall and others 2007, Jones and others 2010 | rock wears by its curvature, on voxels | corners round with rind depth, in closed form |
| Cordonnier and others 2017 | layers of rock, sand, humus and plants; events act on them in turn | layers and events; plants shield the ground |
| Iben and O'Brien 2006 | cracks grown from a stress field on a mesh | the idea of one pattern with many drivers; our pattern needs no growth step |
| Federl and Prusinkiewicz | finite elements for drying mud and bark | that thickness sets the scale |
| Vanek and others 2011 | tiles of several resolutions on the GPU | a page maker that could move there |

## 4. The operators

Order in every history: small hits, decay, heat, frost, run-off, spray and waves, minerals left by drying, springs, wind wear, drifting sand, drying, plants, snow. A melt sets first. A world that was wet and no longer is gets four earlier episodes with its old air. Slow and deep comes first, quick and shallow last.

| Operator | Leaves | Does nothing when |
|---|---|---|
| `cool` | columns or crust plates, ropes, glass, bubbles | the rock never melted |
| `rot` | rind, rust, clay, soil, rounded corners, solution pits | no liquid falls |
| `run` | rills, stream gravel by size, roundness and sorting, silt in sinks | no liquid |
| `frost` | closer joints, angular blocks, sorted ground, wedge plates | no pore liquid, or never in range |
| `heat` | flakes, split stones, grit | no daily swing, or no day |
| `wind` | grooves, polish, cut stones, lag | no air, or wind under threshold |
| `drift` | sand, two families of ripples | same |
| `settle` | dust, varnish, lime, salt holes | no air and no liquid |
| `salts` | spray pits, washed and rounded shore stones | no sea |
| `dry` | mud plates, curled when thin; salt plates | no liquid now or ever |
| `spring` | terraces, lime or silica, mats or iron by temperature | no warm water |
| `hits` | broken soil, pits, stones, darkening | air heavier than about 0.5 t/m2 |
| `grow`, `snow` | plants, lichen; snow, cups, melt holes | no life; too warm or no liquid |

**The page maker** (`page.ts`) wears the body in 8 to 110 fixed steps: faces go back by the rate of each bed, faster along joints; what comes loose lies or slides at 35 degrees; waves cut near open water; a river gets one way out by priority flood (Barnes and others 2014, PRIOR) and a bed that always falls. Then hits, sand banks, and the history at every fourth cell. Same seed, same bits (test).

**Two things the pictures taught**
1. With scree at its foot a wall goes back into a plane at the angle of rest. That is real, but our joints first tripled the wear, so every damp cliff became such a plane.
2. A pattern whose size follows the state smoothly is sheared into fans. Sizes now go in steps; only strengths blend.

## 5. Results

20 tests, 2 s: `node --test tests/*.test.ts`. The older sets still pass with both branches joined: land-kinds 19, terrain 12, planet-surfaces 29, planet-land 25.

**Brightness at every distance** (DERIVED, test: within 22 %)

| Ground | 2 mm | 1 cm | 5 cm | 30 cm | 2 m |
|---|---|---|---|---|---|
| Desert floor | .317 | .308 | .300 | .307 | .313 |
| Mud | .365 | .356 | .352 | .350 | .350 |
| Salt | .683 | .673 | .669 | .668 | .670 |
| Airless | .047 | .046 | .046 | .045 | .045 |
| Bare lava | .061 | .060 | .060 | .059 | .059 |
| Frost ground with snow patches | .571 | .572 | .578 | .655 | .685 |

The last row is the weakest: snow patches grow brighter by a fifth when they go below a pixel.

**One sandstone, eight histories** (`rock-*`; computed on a slope of 0.6; wear in micron a year)

| Case | g | Air, bar | T, K | Rain, m/yr | Rain / take-up | Wind / threshold | Main wear and its rate | Skin age, yr | What changed and why |
|---|---|---|---|---|---|---|---|---|---|
| temperate | 9.81 | 1 | 283 | 1.4 | 2 | 3.7 | frost 63 | 4.7e+3 | soil and turf outpace loss; frost opens joints; scree half grown over |
| desert | 9.81 | 1 | 299 | 0.05 | 0.025 | 3.6 | rot 3.1 | 9.8e+4 | no soil; salt holes along weak beds; varnish; lag stones and sand ripples |
| mountain | 9.81 | 1 | 272 | 1.6 | 5.1 | 3.7 | frost 7.6e+2 | 4.0e+2 | frost opens joints to 0.4 m; scree; snow in hollows |
| coast | 9.81 | 1 | 284 | 0.8 | 1.1 | 3.7 | rot 14 | 2.2e+4 | waves cut a step near the water; spray holes; washed stones |
| mars | 3.71 | 0.007 | 215 | 0 | 0 | 1.9 | wind 4.7 | 6.4e+4 | wet past left holes and rust; since then wind only: cut stones, grooves, dust, large ripples of dark sand |
| airless | 1.62 | 0 | 250 | 0 | 0 | 0 | heat 0.091 | 3.3e+6 | daily heat flakes, broken soil with small bowls, no polish, no rust |
| dense | 8.9 | 92 | 735 | 0 | 0 | 2.3 | wind 0.00028 | 5.0e+8 | almost no wear in 5e8 yr; beds stay sharp; thin sand |
| locked | 11.5 | 1.4 | 271 | 0.35 | 7.7 | 6 | frost 1.2e+3 | 2.5e+2 | no day, so no heat cracks; always just below freezing, so frost works all year; snow stays |

**Titan is not quartz sandstone.** `rock-titan` is the matching case: water ice as bedrock with the same bedding and seed, and soot-like organic sand. At 94 K the ice does not melt, dissolve or decay, frost cannot work (liquid methane stands just above its freezing point and swings by 1 K), and air is thick enough to stop small hits. So walls stay square and sand fills the low ground.

**One basalt flow, eight pictures** (`flow-*`).
- *A year*: crust plates, ropes, gas holes. Wet and dry are nearly the same.
- *Ten thousand years*: dry, sand and dust fill the hollows and the last ropes show on crests; wet, thin brown soil and turf, bare rock only on steep faces.
- *Ten million and a billion*: **these two look alike in each climate, and the wet pair is close to ten thousand years as well.** Part of that is right: a skin is only as old as wear allows. Part is our limit: the page takes off at most 1.1 m near and 5 m far, so the shape of the flow survives. A real flow that old in a wet climate would be gone, leaving deep red soil or a valley. The land model of `planet-land` must carry that change; this page cannot.

**Two worlds nobody chose** (`made-*`, from `derive()`). Set: gravity, air, star, liquid, day, age.
| | heavy | light |
|---|---|---|
| Set | 17.5 m/s2, 6 bar, 4300 K star at 0.62 of our light, water, 7e9 yr, day of 1.9 of ours, granite | 2.9 m/s2, 0.22 bar, 3300 K star at 1.05, brine, 9e8 yr, day of 6, basalt |
| Came out | 273 K, just frozen: no rain today; wet past; winds 3.5 x threshold | 282 K, 0.76 m of rain a year but the air could take up 4.5; winds 4.3 x threshold |
| Odd | The stones are planed by wind in very thick slow air, over old rounded, rusted granite that needs a warmer past. The world sits within a degree of thawing, so a small change of its star would remake it | A world with rain and no puddles: rain fails to wet the ground, salt eats the rock, and fines blow off. Iron stain under a red star makes everything ochre. Whether so small a world could keep its air for 9e8 yr was not checked |

`derive` gives Earth back as 293 K, 9 K swing, 0.70 m/s gusts, 0.90 m rain, and Mars as 215 K, 36 K, 2.2 m/s, no rain (DERIVED, test).

**The walk** (`walk-*`): one carved map of 15 km, one granite, one world. Ridge at 2168 m, dry river with a gravel bed, salt basin at 118 m, dunes behind it. Only height, rain behind the range, drainage, the closed basin and sand supply change. The largest change of any share in a test strip is 0.03 in 0.1 m.


## 6. Cost

**On the CPU, in the background, per page** (one core, TypeScript, `cost.ts`)

| Page | Total | Wear | Hits, routing | Sand | Conditions and history | Kept |
|---|---|---|---|---|---|---|
| 512 cells | 4.2 to 4.4 s | 3.0 to 3.2 | 0.2 | 0.5 | 0.5 | 1.7 MB: height 16 bit, 71 numbers of 8 bit at a quarter of the size. Cover at full size adds 0.26 |
| 256 cells | 0.8 s | 0.5 | 0.04 | 0.1 | 0.1 | 0.42 MB |

Maps are kept as 32-bit floats here; the packed sizes are arithmetic.

**One ask of the ground**, at pixel sizes 1 mm / 1 cm / 10 cm / 1 m (DERIVED counts)

| Ground | Noise | Cell searches | Stone searches |
|---|---|---|---|
| Mud | 46 / 39 / 20 / 20 | 3 / 3 / 1 / 1 | 13 / 6 / 0 / 0 |
| Dune | 17 / 17 / 12 / 5 | 2 / 0 / 0 / 0 | 8 / 5 / 1 / 0 |
| Scree and frost | 82 / 72 / 47 / 16 | 11 / 4 / 2 / 0 | 8 / 5 / 1 / 0 |
| Rock face | 42 / 39 / 28 / 17 | 4 / 4 / 3 / 1 | 0 |
| Airless | 16 / 13 / 8 / 5 | 9 / 7 / 3 / 0 | 9 / 5 / 1 / 0 |
| Turf | 71 / 62 / 40 / 27 | 9 / 5 / 2 / 0 | 7 / 5 / 1 / 0 |

A noise is about 25 operations, a cell search about 120, a stone search about 200 (counted from the code by hand). A cm-sized ask therefore takes some 1.5 to 3.5 thousand operations and 4 to 6 texture reads for the state.

| Setting at 3024 x 1890 | Asks a pixel | Rough total a frame |
|---|---|---|
| Reference: colour and slope asked at every pixel | 5 (4 for slope) | 5.7 M pixels x 5 x 2.5 k = 71 G operations. Too much for 60 fps |
| Default: slope from the tile where a cell is under a pixel; one ask for colour | 1 | 14 G, before new tile rows |
| Cheap: colour kept in the tile too, asked again only under 2 m from the eye | about 0.1 | 1.5 to 3 G with tile rows |

These are counts turned into sums, not timings. Only the reference was drawn. The default and cheap versions are proposals, **not built and not compared side by side**.

## 7. What we must build

| Piece | Exists | Missing | Inputs | Memory | Cost | Needed at | Cheapest good version |
|---|---|---|---|---|---|---|---|
| Conditions and history on the worker | `conditions.ts`, `history.ts`, `operators.ts` | a queue beside the land worker; climate maps in place of `Spot.wet`, `dT` | record, land maps | none kept | 0.13 s for 64 x 64 places, 0.5 s for 128 x 128 | all pages | one history for a whole page |
| Page maker | `page.ts` | `det.ts` powers in place of engine ones, for equal bits on all machines; Rust | body, seed | working arrays 10 MB | 4.4 s at 512, 0.8 s at 256 | cells of 0.1 to 4 m | 256 cells |
| State textures | 71 planes of floats | packing to 8 bit; most ground uses 25 to 40 | page | table above | 4 to 6 texture reads | under 1 km | 32 numbers |
| Pattern library | `lib.ts`, `cells.ts` | WGSL copy, tested number for number | seed | none | table above | under 1 km | drop the third size of each |
| Tile maker | `makers/land/land-kinds/tiles.ts` | compute passes, moving rows | state, patterns | as in `land-kinds.md` | one ask a cell | under 1 km | - |
| Rock and stones as solids | height only | reads in the octree cell, as `terrain-shared` says | same patterns | brick | - | under 30 m | height |
| Shares from maps | `Spot` | area, sink, sand, vents from `planet-land`; waves from `ocean-2` | maps | in maps | 1 read | all | - |

Build order: pattern library with its test; state packing; `ground()` in WGSL against this code; page maker on the worker; climate maps; solids.

## 8. Rounds

| Round | Worst faults seen | Cause found and cured |
|---|---|---|
| 1 | cream-coloured rock, all scree, stones in rings | banked sand followed circles, not the stone's own outline; flat tops wore as fast as walls |
| 2 | saw teeth at steps, mud in a grid, a dent in every scene | steps now meet at the joint; mud uses cells with younger cracks inside; water cut round pits and never filled them |
| 3 | damp cliffs became straight 35 degree planes | frost ran too fast in mild climates; joints tripled the wear |
| 4 | snow at 22 C, sea wearing the whole plain, fans of stripes | snow needs a mean near freezing; waves act only near open water; pattern sizes now go in steps |
| 5 | old and young wet lava alike, dust missing | soil keeps its own, longer age; dust joins loose ground |
| 6 | the river ran nowhere; the lake was grey from afar | priority flood and a falling bed; basins kept their silt |
| 7 | the weak close-ups were buried in soil | soil was made faster than rock can turn to it; caught by a test |
| 8 | loose ground hung down walls like icicles; scree like sand | cover is read at full size and ends at the wall; large stones count fully in scree |
| 9 | no rust or varnish on any wall; pale Mars | found in the table of numbers, not in a picture: decay wiped its own coat, sand scoured whole walls. Dust now falls last |
| 10 | zigzag bands in Titan's ice | a bend typed in by hand; now it follows the tilt of the layers |

| 11 | white specks in lava cracks, collars round cobbles, lichen on ice, grainy old snow | an amount of zero still drew frost in deep cracks (now a test); sand banks fit the stone; lichen needs rock; snow cups are wide and smooth |

**The weak close-ups named in the brief, judged by us alone**

| Subject | Now | Left to do |
|---|---|---|
| Granite | better: joints, crystals, lichen, half buried stones | corners could be rounder |
| Salt | better: tilted plates, broken rims, real cracks | dust in low places |
| Glacier ice | better: layers and blue depth, no plaster or round holes | light inside the ice is a surface trick, not traced |
| Old snow | better: smooth cups, no popcorn | seams between cups too sharp in places |
| Sandstone holes | the punched round holes are gone and beds show, but hardly any holes are left in the close-up; rubble hides most of the rock | larger hollows need solids |
| Slate | **no better than the old one**: the wire cracks are gone, but so are the clear sheets, hidden by soil and lichen | stacked sheets as solids; less soil |
| Obsidian | mirror shine and dust in hollows, but it **still looks like loose curved tiles** | chips must be cut from a solid block, not laid on a height |

Only the sheet of round 5 was kept (`rounds/5.png`); the others were overwritten, which is a gap against the rule of keeping one from each. The `walk-*`, `made-*`, `flow-*` and some `c-*` pictures were drawn one to three commits before the last, so their snow and stones differ slightly from what the code gives now.

## 9. What still gives it away

**In the pictures**
1. Turf is a stand-in: short bumps, not blades. It is the first thing the eye rejects in the temperate view. `living-ground` owns it.
2. Everything is a height. Walls cannot overhang, so there is no sea notch, no undercut base, no hollow you could sit in, though wind and waves should leave them.
3. Some lips still drip: thin vertical streaks where flat ground turns into a wall within one cell. Clearest near the eye in `rock-coast`. A solid instead of a height cures it.
4. The same body in every picture shows the same outline. That is the point of the proof, but not of a planet.
5. Far slopes on the 15 m map are smooth between their gullies.
6. Overcast light has no traced bounce and looks flat in hollows.
7. River gravel lies as separate stones, not packed and tilted.
8. The sea is speckled and has no surf.

**In the causes: looks still set by hand**
- *Constants without a source*: strength of drawn relief (roughness 1.1 cm, step 3 cm for unbroken joints), curl of mud edges, height of salt rims (5 cm), share of joints that stay shut (a third), ripple height, density of small pits, rope width (8.5 cm), snow cup size (0.42 m), terrace step (7.5 cm).
- *Rates tied to one number each*: heat stress, spray holes, regolith power, lag growth, dust in 50 years.
- *World records*: temperature swings, gusts and `wetPast` of the named worlds are typed in; only made worlds derive them.
- *Rain of the walk* follows a hand-drawn rain shadow; `planet-clouds` should give it. Dunes there are laid by a wave pattern, not by sand flow.
- *How much rock comes off* is capped (1.5 m near, 5 to 6 m far) so that the body stays one body.
- *Snow line, plant cover, lichen* are smooth steps in warmth and dryness, not growth.
- *Lichen colours* and mineral spectra are from memory.
- *Bands in a rock* (thickness, tone, sloping laminae) are rock properties here; the wind or river that laid them is not modelled.
- *Not modelled*: glaciers moving, landslides, soil layers, burrowing, fire, carbon dioxide frost, tides, chemistry in hot dense air.

## 10. Not opened, and downloads to ask for

Refused by the session's network rules: en.wikipedia.org, arxiv.org, esurf.copernicus.org, ncbi.nlm.nih.gov, pubs.usgs.gov, api.crossref.org. Wanted first: arXiv 1201.4353 (Kok and others, wind), 1211.6762 (Goehring, cracks), 1807.06126 (drying films); Heimsath 1997; Attal and Lave 2009 for wear a km by rock; the USGS spectral library.
