# One march for every volume

24 December 2026. Design for H5; nothing was run. Places: P = `PLAN.md` line, T = `TRANSPORT.md`, S = `inside-shells/REPORT.md` section, D = `DISC-PORT.md`, O = `object-speed.md`. Times are from an M3 Pro, often shared: compare only within one entry.

**Methods do not carry over by themselves.** Storing the field made the disc roughly 6 to 30 times faster and galaxy dust slower. Fewer rays won outside a galaxy and lost inside. What decides: does the thing fit in cells the size of a pixel, how much of its cost is noise, and which changes slower, the thing or its picture.

## 1. Methods against volumes

yes; ~ = with the change named; no. **Outside the dust and disc columns this is judgement from the cause, not a result.**

| | Galaxy dust, gas | Nebulae, remnants, planetary nebulae | Jets (young star, hole) | Hole's disc | Clouds, dust storms, smoke, plumes | Air, haze, fog, god rays | Water | Giants' depths | Comet tail (not built yet, 25 December), aurora, warm star dust | First light |
|---|---|---|---|---|---|---|---|---|---|---|
| **1 Skip empty** | outside yes; inside no: never empty | yes | yes | ~ meet its surface in closed form | yes, a map per layer | no: fills all | no | ~ between decks | yes, best case | no |
| **2 Steps by depth and pixel** | ~ fixed count of dust reads | yes | yes | ~ along the bent path | yes | ~ long steps fail at dusk | yes | yes | ~ thin: by pixel only | yes |
| **3 Detail by pixel** | yes, in use | yes | yes | ~ in r, angle | ~ edges must not fade | no detail | no detail | yes | yes | yes |
| **4 Stored light** | ~ cells tied to the galaxy | ~ own star is exact | ~ young star's only | ~ thick discs only | yes | yes | yes | yes | ~ star dust only; comet: not built | no: glows |
| **5 Stored field** | no: too many cells | yes | yes | yes | ~ broad part stored, edge from noise | ~ tables | ~ tables | ~ near bricks | yes | yes |
| **6 Few rays, rebuild** | outside ~; inside no | ~ thin bright rims need every ray | ~ same | yes, not at the photon ring | yes | yes | yes | yes | yes | yes |
| **7 Kept picture, moved** | yes, from outside | yes | ~ young star's only | no: keep the gas, not the picture | ~ moved by wind too | no: cheap table | no | ~ far only | ~ aurora no | yes |
| **8 Depth shells** | yes, from inside | ~ needs own distance | no | no | no: too near, changes | no | no | no | no | ~ when inside it |
| **9 Coarser in angle** | no: threads break up | no | no | ~ far side only | ~ under haze | yes | yes | ~ | yes | yes |
| **10 Early stop** | ~ little gained | yes | no: thin | yes | yes | no | yes | yes | no | yes |
| **11 Kernel per kind** | yes | yes | yes | yes, own pass | yes | table | yes | yes | yes | yes |
| **12 One budget** | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |

**What we know**

| | Measured here | Only counted or modelled | Failed |
|---|---|---|---|
| **1, 11** | Split kernels with skipping, together: disc view -89 ms, close -71, triple -43, face -31, Sun -0.7 (P81) | Cloud 79 to 43 steps (planet-speed); aurora 2871 to 268 reads (planet-aurora) | Same skipping in one big kernel: +28 ms (P35). Skipping tiles: 0-3 % are empty (P575) |
| **2** | Placed samples: disc view -42 %, triple -45, Sun -11, face +1 (P269, not landed). Feeding disc: 10 of 14.5 ms do not depend on steps (O 3) | Rays under 1/1000 of peak take 75 % (edge), 50 % (close) of steps; 4-8 times longer steps there: 2.5 and 1.6 times fewer in all (P717) | Fine dust walk at the Sun: 396 to 516 ms (P406). A count of reads that varies by frame flickers (P426) |
| **3** | Dust evaluates only about 3 octaves a step (P25) | - | Coarser tree levels (P717) |
| **4** | Starlight every second step: -14 ms, no visible change (P179) | Cells for air and cloud: .8 ms a frame, 95 MB (sky-light) | Cells tied to the **view** drew lines (P256) and bands (P724) |
| **5** | Disc, a ray a pixel: 1526 / 1134 ms to 45-82 / 55-178 (P496, P511); 105 MB, saw teeth near; 15 % of the light still missing (P947) | One coarse dust box: at best 4 of 6.5 octaves saved (P494) | Dust: slower in 10 of 10 scenes (P118) |
| **6** | Face-on: 85 ms against 122-127, nearer the truth (P285). Disc, a ray for 4 pixels: 17-20 ms + 3 to fill (P511) | Cloud, 1 ray in 16 (planet-speed); a storm is still too dear (planet-weather-2) | At the Sun 523 ms against 361; rebuild alone 135 (P377) |
| **7** | Whole frames: face 119 to 32 ms, edge 181 to 47, close 422 to 86, triple 373 to 54 (P443) | Moving tiles by stored distance: processor only (PAGES-NEED) | One distance for dust and nebula: drawn twice (S 19) |
| **8** | Sun 437 to 120 ms, arm 334 to 97, steady flight (P439) | 24-28 ms with tiles that live longer (T) | Copies kept twice as long: detail lost (S 4) |
| **9** | - | - | Half the rays from 1.37 kpc: threads turn to dots (P439). Half-size outer shells: arm blurred (P513) |
| **10** | Cutting thin dust: 135 against about 150 ms (P504) | Noise skipped where it cannot show: 57-88 % of steps (P145) | Long steps behind dust: dropped (P717) |
| **12** | - | Overshoot within 10 % and one tile (T) | - |

Noise is the cost to look for: without it the near march falls from 150 to 78 ms (P504), the disc from 1526 to 418 (P496).

## 2. The service

**A kind hands in two functions and one small record; four more functions are optional.** The functions and the meaning of `Way` and `s` are in MODULES 1.2; in short: `K_at` and `K_most`, then `K_stride`, `K_over`, `K_fill`, `K_was`.

```ts
interface Nature<R> { path?: 'lens';  smooth?: boolean;          // smooth: no detail finer than its bounds
  store?: { chart: 'box' | 'polar' | 'column' | 'sphere'; cells: Vec3; slices: number;
            format: 'r8unorm' | 'r16float' | 'rgba8unorm' | 'rgba16float'; levels: number };
  step?: { share: number; depth: number };                       // of K_stride, and of optical depth, a step may take; set against its own reference
  keeps(r: R, lengthM: number): number;                          // seconds until something moved by this length (a pixel there)
  lives?(r: R, lengthM: number): number }                        // seconds a pattern of this size exists
```

**It gets, without code of its own:**

- **Skipping** where `K_most`, or the store's own largest value, is 0. Any other value only tells how little the rest of a ray can still add. It never sets a step, so a loose one costs time and nothing else.
- **Steps** from one rule, the least of: `step.share` of `K_stride`; `step.depth` of optical depth; what the step can still show. Without `K_stride`: two cells of the store **along the ray**, so that a thin layer met at a slant takes long steps by itself; without a store, the pixel's width. Decks of cloud, layers of dust, giants' bands, fronts of nebulae and thin discs hand in `K_stride`. The number of reads never depends on the frame's jitter.
- **Level** from `fp` and the knob `e`.
- **The store**, filled a slice at a time within the budget; each slice is swapped in whole, and after a jump all are filled at one T.
  - It holds a quantity that **adds up** (density, not its logarithm), so that a coarser level is a plain mean. `levels` says how many such means stay true: the disc keeps 2, a third made its gas 3 to 11 % too deep. Past the last one the next rung of detail takes over.
  - The chart sets the edges: `polar` and `sphere` repeat round, the rest hold.
  - `store_age(row, uvw)` is the time since that slice was made. A kind whose gas moves turns or carries it by that, on top of `delay`; else it stands still between fills and jumps at each.
- **Rays** at every pixel, 1 in 4 or 1 in 16, by `smooth`, cell size on screen and knob; one rebuild pass for all.
- **Kept pictures, shells and tiles** where section 3 allows, **light** (section 4), its own kernel, budget, guard, and a count of rays that hit a cap.

**Joins.** Solid things end the ray at `seen_dist`. Volumes that lie apart are joined near to far by the distance word. Volumes that overlap (nebula in dust, plume in cloud) share **one** loop, their media added. Smooth ones (air, haze) answer `K_over` for each stretch between the others' cuts.

**The two hard cases.** *The disc:* `path: 'lens'`, so `Way` comes from `ray_at` with direction, energy and delay; `K_at` works out its own shift; the store is polar in the gas's own time, read at `delay - store_age` (the clock rule in D). *Near cloud:* the broad shape is stored in columns and fine billows are added in `K_at` by footprint. Shade must use the same billows: a simpler density left lumps unshaded (planet-speed).

## 3. Time

**Keep whichever changes slower: the field, the picture, or neither.** `keeps` and `lives` decide.

| Thing | Field | Picture | So |
|---|---|---|---|
| Dust, gas, nebulae, remnants | never changes | parallax only | keep the picture, move by distance |
| Disc | shears and is born anew: near the hole patches last 2 to 21 GM/c^3 | different from frame to frame at show speed | keep the field in its turning chart, each slice turned by its age; **no picture history** at first |
| Clouds, smoke, storms | minutes; drift | parallax and wind | keep both: `K_was` moves it by the `medium` field, then parallax |
| Jet of a hole, aurora, flares | seconds | useless | store the slow part, draw the picture each frame |
| Air, haze, water light | with the sun | - | tables; no history |

- **Finding history:** the pixel's distance word gives a point, `K_was` says where that matter was, and that point is looked up in the old picture. Light and dust move by their own distances.
- **Thrown away when** the old place was off screen or hidden, its distance disagrees, its light key changed, it is older than `keeps` for one pixel, or its pattern did not exist yet. Ages run in the thing's own time.
- **What shows then:** a fresh result in the same frame from a quarter of the rays, held to its neighbours: soft, never grain or empty. Shells do this at starts, with full copies 4 frames later each (S 10).
- **Swap, do not fade.** A 4-frame fade cured popping (S 8) but showed a nebula twice in fast turns (S 19). Copies must agree to a pixel at the swap, or the piece is drawn fresh.
- **No settling:** moving and held frames use the same steps and filter. Today they do not, and the picture brightens on stopping.

## 4. Light between volumes

One store, `volume_light(p, fp)`, inside `light_at`. No kind has its own.

1. **Each volume writes once** into cells what it holds: extinction, share scattered, glow.
2. **Beam:** how much of each strong source reaches each cell, through cloud, haze, dust, smoke and water together. So a cloud shades the haze, and god rays need no pass of their own.
3. **The rest:** four numbers a cell, passed from cell to cell. A nebula's glow or a flash starts in its own cell and lights what is near.
4. **Blocks belong to places, not to the view:** the galaxy's tree, nested blocks round a planet's camera held to the ground, a small one for a plume. An outer block feeds the edge of the inner.

A source inside a volume, such as a nebula's own star, stays exact and is left out of the cells, or it counts twice. For the galaxy, today's starlight table and region light stay behind this function until cells do better. The method is sky-light's, a processor reference: **its cost is counted, not timed.**

## 5. Order

| # | Step | The one measurement that decides (bench-2, A against B, same frames) |
|---|---|---|
| 0 | `K_at`, `K_most`, `K_stride`, glue; dust and nebulae moved over unchanged | Frame time not worse by more than 2 %, pictures equal |
| **1** | **Longer steps on rays that add almost nothing**, for all kinds, judged against the darkest level the present exposure shows | Edge and close: ms, and share of pixels off by over 2 levels at normal **and** 30 times contrast |
| **2** | **The store** (`K_fill`, slices, largest values), first the disc, then remnants and jets | First, per kind: ms with its noise off. Store it if noise is over half. Then ms at equal error, near and far |
| **3** | **Few rays and one rebuild pass**, first on the disc, then clouds | The rebuild's own ms at 3024 x 1890. Go on only if rays plus rebuild are under 60 % of full rays at the same weighted error, in motion |
| 4 | Light store: beam first, then cells | ms a frame with one sun over cloud and haze; error against sky-light's reference |
| 5 | Kept pictures by `K_was`, for clouds | Ghosting and flicker in a turn and in wind, against no history |
| 6 | One budget over all | Worst frame when three kinds want work at once |

Shells and pages return by their own lists and are not counted here. Step 1 is first because it is one change in one rule. Its gain is only modelled, and an earlier claim that faint rays can be **left out** was withdrawn (P883: 23 % of them were off by over a level). So: longer steps, never no ray, and measure before landing.

## 6. What I would not share

| Not shared | Why |
|---|---|
| Step sizes, cuts, ray shares, filter widths | Tuned on dust; each kind sets them against its own reference |
| A stored field for galaxy dust | Slower in every scene |
| Picture history for the disc | Shear and bent paths smear it |
| Shells for clouds, plumes, anything near | Shells need far, still matter |
| The air table | Better than any march; it only answers `K_over` |
| Bent paths | The lens system's; straight kinds must not pay for `Way`, so the glue leaves its fields out |
| Water's surface, photon ring, rims of remnants | Edges: they need every ray |
| One big kernel | Failed (P35) |

**Open:** the disc's missing 15 % of light must be found before step 2 is judged on it; whether adding media in one loop costs more registers than it saves. (`K_most` for noise that is not stored may be too loose to help beyond finding emptiness; nothing else rests on it now.)

**Changed on 24 December,** after the disc was written as the first kind (rulings in MODULES 9): `K_stride` is back, optional; `K_most` finds emptiness and no longer sets steps; `Nature` has `step`, and `format` and `levels` for the store; stores hold what adds up; new `store_age`; light in memory by the one rule of MODULES 2.2.
