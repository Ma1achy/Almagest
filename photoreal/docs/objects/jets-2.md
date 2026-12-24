# Jets that flow (jets-2)

Second job on jets. The first one (`jets-nuclei.md`) drew them by recipe: noise wrapped on tubes and cones. The owner's verdict was that nothing looked as if it moved there. Here the shape comes from solved gas flow. Reading: `jet-rendering-review.md`. Labels as in the common rules. No paper could be opened from this machine; all outside facts are SECONDHAND or PRIOR.

## 1. The idea

1. **Solve** the gas: 3D, compressible, with cooling (young stars) or with a magnetic field and electron ageing (radio sources). Our own solver, one code for every kind.
2. **Light from what the flow did.** Young stars: line light is *the heat each cell really lost in that step*, split by the temperature at which it left. Radio: pressure of the jet's own gas times field across the line of sight, aged by the history each cell carries, and only from gas that has met a shock.
3. **March and photograph** linear light: absorption, starlight on dust, glare, exposure, film curve. No survey stretch.
4. **Detail finer than the grid** hangs on the gas: three labels say where each bit of gas began, and noise is read at the labels, so flow draws the pattern out by itself.

Nothing in the picture is drawn by hand: no cones, no arrowheads, no lobe outline.

## 2. What the solver taught us

| Seen in the runs | Consequence for drawing |
|---|---|
| Fronts differ because each is a different sum of merged pulses. Small ones near the star catch up, merge, and grow into the few wide ones far out | a list of equal arrowheads can never look right |
| The bright cap (sulphur) sits **inside** the bow (hydrogen): it is the jet's own gas piling up, the bow is outer gas pushed aside. They are two surfaces, and they part company on the wings | one skin with two colours is wrong |
| The pushed-aside sheath of earlier fronts overlaps the next: dim, wide, always there | "gas between the fronts" comes free |
| The jet touches its bowl on one side when the axis wanders; that side lights up | one-sided gaps and spurs |
| Light doubles hold a fat cocoon only if the two lobes push on each other at the middle; with an open middle the lobe drains and thins | mirror at the source plane |
| A beam that wanders makes a lobe on one side of itself, with the hot spot on its rim | lopsided lobes, not balloons |
| Threads are field drawn out by backflow round the head; they curl, and are few | no combing |
| A wind faster than sound outside bends both jets in a few jet radii; the tails then tear into separate strands | the two tails join only far down |
| If all jet gas shines, the beam outshines the lobe; if only shocked gas shines, hot spots and lobes win, as seen | carry one more number: share of shining gas |

## 3. The solver (`flow.cpp`, `flow.py`)

| Part | How | Exact or approximate |
|---|---|---|
| Equations | ideal gas with magnetic field, Newtonian | beams move near light speed: **approximate**; the inlet speed stands for momentum, beaming is applied afterwards |
| Scheme | uniform grid, slopes limited, half step, HLLD fluxes, one direction at a time in six orders | second order in smooth flow; tested against Sod's exact solution (mean density error under 0.004 at 256 cells) and the Brio–Wu tube |
| Strong shocks | beside a cell where pressure jumps more than twofold the two-wave flux is used | needed: HLLD alone grows a ripple along shocks |
| Divergence of the field | carried away at the fastest speed and damped | approximate, small (tested) |
| Cooling | exponential step per cell towards a floor, usual solar curve as a fit | the curve is a fit (PRIOR, ~30%); **cooling layers are kept at least ~1 cell thick**, so real layers of 2–20 au are drawn 15–50 au thick |
| Ageing | integral of B² + microwave field along the gas's path; halved at shocks | adiabatic losses left out |
| Shining gas | starts at 6%, moves half way to all of the jet's gas at each strong shock step | recipe (PRIOR) |
| Quiet gas | blocks of 16³ that do not move are skipped, exactly | exact |
| Late refinement | twice the cells for the last part of the run | small eddies need about one turnover to appear |

Two mistakes worth remembering. (1) The field-cleaning pair must get the same half step as the rest, or it grows into a zigzag that heats the gas. (2) A pressure floor given as a temperature must lie below the coldest dense clump, or the clump explodes.

**Speed (measured here, 4 server CPU cores):** 19–21 million cell-steps a second with a field and two scalars.

## 4. Three ways to draw it at run time, compared (`compare-ways.png`)

Same source, same view, same light. Top to bottom: full solve (400×112×112); coarse solve (144×48×48); coarse solve plus carried detail; closed forms.

| Way | Picture | Cost |
|---|---|---|
| (a) solved in the background, coarse | fronts in the right places, but **twice too fat and smooth**; the beam has only 2.4 cells across its half width | 0.4 billion cell-steps |
| (a+) with carried detail | hardly better: detail cannot replace a thin front that is not there | + one noise read at three labels |
| (b) full solve, kept as a piece | clearly best; thin caps, bows, broken wings, spurs | 17 billion cell-steps once, then only the reads |
| (c) closed forms: merging lumps in free flight (exact) with bundles of small bows (recipe) | wrong at first glance: every front the same arrowhead, mottled filling | no memory; ~7 bows a front, ~10 fronts in reach of a sample |

**Choice: (b) with (a) behind it.** A small library of solved pieces shipped or solved at first start; the engine's own background solve then replaces the piece with this object's own flow. The beam's half width must hold **at least 6 cells**; below that nothing helps. (c) keeps one use: `closed.pulses` gives exact times and places of merging fronts, good for the far view, where the whole jet is a string of points.

**Any time, no history.** A flow forgets its past after one crossing of the box. State at time t = solve from t − T_cross with the inlet that the seed prescribes for that span (the inlet is a pure function of seed and time). So any date can be asked for, and the answer does not depend on how one arrived there. Between stored states, blend two states carried along the velocity.

## 5. What a pixel costs (counted by `cost.py`, not timed)

| Setting | Step (cells) | Reads a sample | Samples on a lit pixel, mean / 95% | Difference from reference, median / 95% | Reads a pixel |
|---|---|---|---|---|---|
| Reference | 0.6 | 8 (smooth cubic) | 162–190 / 199–227 | – | ~1,400 |
| Default | 1.0, 8 bits a channel | 8 | 97–113 / 119–136 | 0.1% / 1% | ~850 |
| Cheap | 1.6, 8 bits, plain linear | 1 | 60–67 / 75–85 | 0.3–0.7% / 3–8% | ~65 |

First column of each pair: young star; second: bent tail. `cost-settings.png` shows the three side by side with the difference raised 30 times. The cheap one shows a thin outline at the brightest edges when raised 30 times, none by eye.

- **Biggest item:** reads per pixel. The smooth cubic read is only needed when a cell covers more than ~2 pixels; elsewhere one linear read is right. That is the first cut, and it is worth a factor of 8.
- Second: steps. A step should follow pixel size: 1.6 cells near, more when a cell is under a pixel (use smaller copies of the texture).
- At the cheap setting a jet filling the whole 3024×1890 screen costs ~370 million reads a frame; at quarter resolution with history ~23 million. A jet of 300×100 pixels costs ~2 million reads.
- **Memory:** 4–5 million cells; one rgba8 texture 19–20 MB, blocks that hold something 9–19 MB. Eight bits on a logarithmic scale over 6.5 decades loses nothing visible; 4.5 decades loses the faint tails.
- **Dust and starlight** near a young star: one more rgba8 texture at half resolution (2.5 MB), rebuilt only when the state changes: one ray to the star per cell.

## 6. What we must build

| Piece | Exists | Missing | Inputs, seed | Memory | Cost | Distance | Depends on | Cheapest → better |
|---|---|---|---|---|---|---|---|---|
| Flow library | reference: `tools/objects/jets-2/flow.cpp`, `scenes.py` | packed pieces and loader | kind, piece number | 10–20 MB a piece loaded; 1–3 loaded | none per frame | object over ~50 pixels | – | 2 pieces a kind, turned and mirrored → 8 |
| Background solver | same, on CPU | compute-shader version, a few milliseconds a frame | launch history from seed; outer density from the parent's gas | 11–14 floats a cell while solving: 220–280 MB for 5 M cells; halve with half floats | ~2,500 operations a cell-step (count of the kernel, ±30%), 4×10¹³ a piece | when an object is approached | library | hydro only (6 variables) → field and labels |
| Volume in the march | primitive list with four kinds: `src/photometric/volume/layout.ts:62`, source record with its own box: `src/photometric/volume/prims.ts:15` | primitive "stored flow": box frame, 8³ block map, log-coded texture, per-channel colour | – | block map 10 kB | section 5 | same | octree node | linear read → cubic near |
| Line light | – | 3 line strengths → colours by eye; the split in `scenes.lines` | – | – | 3 multiplies a sample | same | above | 3 lines → 5 |
| Synchrotron | – | the field's direction matters: store B (3 channels) or light for one view | – | +1 texture | ~30 operations | same | above | ignore direction → exact |
| Ageing | table in `jets-nuclei/synch.py` | loss integral as a channel | – | 1 channel | 1 table read | same | above | bake three bands |
| Starlight on dust | – | soft shadow of a flared disc, one ray a cell | star, disc | 2.5 MB | on change only | under ~1 pc | dust in the march | – |
| Far view | star pass | string of points from `closed.pulses`; whole-object light kept | same seed | 32 B a front | none | under ~50 pixels | – | – |
| Lit gas of a galaxy | dust march; cone recipe in `jets-nuclei` | direction mask of the torus with soft edges; photon budget along rays (`lit.shadow`) | nucleus | mask 32 kB; column map at a third of the resolution | 2 reads a sample | kiloparsecs | galaxy gas | mask → budget |

**Build order.** 1 stored-flow primitive with one library piece, linear reads. 2 eight-bit coding, block map, step by pixel size. 3 hand-over to points. 4 starlight and disc shadow. 5 radio pieces. 6 background solver (hydro first). 7 lit gas.

**Books.** A jet's light is the energy its gas loses, so it is taken from the source's wind power; radio light likewise from jet power. Nothing is added to the parent.
