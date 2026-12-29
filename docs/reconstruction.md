# Reconstruction: what cleans the picture, and in what order

24 December 2026. One pipeline; every stage is a parameter and all off is the raw picture. MEASURED = by an earlier lane, place named; COUNTED = from code or sizes; nothing here has been timed on this engine yet. Sizes for 3024 x 1890, marches at 1512 x 945. The tables describe the engine before these stages.

## What the engine reuses today (COUNTED, 5a4b924f1)

| View | Moving | Stopped |
|---|---|---|
| Outside a galaxy | closure pages: four depth segments a ray, made ahead, read at their own parallax (`volume/closure.ts`) | page fades into the mean of 16 marches |
| **Inside a galaxy** | **nothing.** Every ray is marched every frame, always at jitter point 0, then a 3 x 3 tent. The kept depth shells are on `exp/inside-shells*` and are not in this engine | 3 frames held, then the mean of 16 marches |
| Stars, planets, far galaxies | drawn afresh, each with its own edge filter | the same |

So the grain of a moving view is fixed to the screen, and the dust slides under it. Dust also uses another filter width when moving (.12 of a step) than when stopped (.03): the picture changes on stopping by design.

## Which stage takes away which error

| Error | Kind | Stage |
|---|---|---|
| Step and pixel jitter of the march | noise, different each frame if the jitter moves | 1 and 2 |
| Mean of exp over noisy columns: too bright (Sun +26 to +29 %, MEASURED, transport lane) | bias; averaging colour keeps it | 2, since it averages optical depth by layer |
| Steps longer than a thin lane; dust filter of 2 px | bias | **none.** Only better steps. History cannot find what no ray saw |
| Lane edges and dust crawling below a pixel | aliasing | 2, then 4 |
| Star edges | none left: spline of a third of a square pixel | none; no stage may touch them |
| Random lights (coming) | noise | 2; the picks may also be reused (stage 1) |
| Half-size dust on a full-size screen | blur | 5, then the split blur H |

## Order in the frame

`march by layer -> [1 reuse, 2 layers averaged by depth] -> [3 neural, on the layers] -> join layers -> [H: rays laid down with the stars' spot] -> stars, sky, bodies -> [4 TAA, 5 larger size] -> telescope blur (H: the rest of the blur) -> meter -> camera noise -> tone`

- **TAA sits before the telescope, in linear light.** So a change of exposure, camera noise or tone cannot spoil its history, and the blur works on a clean picture. The old one sat after tone mapping and allowed 1 % of change: it could do nothing.
- **TAA leaves point stars out.** It averages the picture without them and puts this frame's stars back: no ghost can trail a star. Stars behind dust still take their dimming from the dust planes, which stage 2 cleans.
- **H (the owner's split blur) belongs after 2.** Its study found 1.5 to 10 times less error if every ray were true, almost nothing with today's march, and no gain moving, because one frame has too few rays. Stage 2 kept each sample's own place in its texel for that. It no longer does: shown from the nearest sample, detail crawled (below).

## What each stage needs

| | 1 + 2 Layers | 3 Neural | 4 TAA | 5 Larger size | H |
|---|---|---|---|---|---|
| Motion | each layer by its own dust depth | as 2 | one a pixel: dust, sky or body, whichever gives most light | as 4 | as 2 |
| Depth | 4 layers, from the march (`DV_SEGMENTED` already cuts it) | as 2 | the 8 dust depths a ray; body distance | as 4 | - |
| Valid when | same scene, bands, size; layer sheared little | as 2 | same scene, bands, size; no cut | as 4 | as 2 |
| Newly seen | count starts at 1, neighbours help by the noise they explain | as 2 | this frame alone | this frame alone | tent |
| Several transparent things | yes, a history each | yes | no: history is shortened where two parts of equal weight move apart | as 4 | yes |
| Wavelengths | dust as one column, light in 3 channels, joined with each band's own opacity | must be the same | 3 channels, box a channel | as 4 | sharpest channel sets the spacing |
| Memory | 91 MB | under 1 MB | 46 MB | 0 more: TAA's history is full size | 0 more on 2 |
| Bound per pass (`gpu-work.json`) | 1512 x 945 x 4 layers, fixed reads | same, fixed kernel | 3024 x 1890, fixed reads, two passes | the same | 1512 x 945 |
| Cost known | 4.0 ms median, 6.4 p95 (MEASURED, 22 Dec, old engine) | 2.3 to 2.9 ms, estimate only | unknown | unknown | unknown |

## What the studies said (24 December, on the processor; a made-up dust field, the engine's own shaders)

Errors are in levels of 255 against an exact answer; the second number is change from frame to frame. None of it is a time, and none of it is a real galaxy (`tools/reconstruct/`).

- **The tent is the largest error of a moving frame.** With no grain at all today's picture is still 4.27 off; with grain 4.3 to 5.1. So history must take the tent's place.
- **TAA behind the tent gains nothing** (4.9 against 5.0). In place of it: 3.9 slow, 3.1 turning, 3.4 on stopping, but worse in flight (5.7 at 4 px a frame, 5.4 fast). TAA lands only together with the layers.
- **Random lights: the noise is what the layers remove.** 300 lights; a shadow costs 6 light tests; the budget is in light tests a sample. The cut through the light tree gets its best setting, searched over whole rays against the exact answer. Error after the layers, change from frame to frame in brackets where it matters:

| Budget | View | Cut | Random, a reservoir |
|---|---|---|---|
| 40 (5 branches) | held | 5.8 | **1.3** |
| | 1.5 texels a frame | 4.8 | **1.6** |
| | 6 texels a frame | 5.9 (2.2) | 5.4 (**7.4**: it crawls) |
| | ahead | 6.6 | **2.1** |
| 160 (20 branches) | held, 1.5 texels, ahead | 5.6, 4.8, 5.6 | **.8, 1.1, 1.4** |
| | 6 texels a frame | 6.4 (2.1) | **3.0** (4.1) |
| 600 (75 branches) | held, 1.5, 6, ahead | .8, 1.2, 1.5, 1.1 | .6, .9, 1.8, 1.1: even |

  The cut is quiet and wrong: its error is a bias, which no average takes away. Random is noisy and right, and raw it is 2 to 5 times worse. With thin dust in front (budget 40) it holds held (6.4 against 2.8) and slow (8.1 against 4.1); in fast flight both fail (35 and 20) and random crawls more. **So: random where the budget is a small part of the lights and the view is held or slow; the cut in fast flight, or when it can open a quarter of all branches.** Random picks going down the tree were never better than the reservoir at the small budgets.

  Today's engine has no such tree yet: stars come from a table and star-forming regions from cells that sum up to 256 of them exactly (`region_froxel`). The choice matters when many lights with shadows arrive.

- **The split blur on top of the layers: small gain, or harm.** Each ray adds its difference from the layers' picture to the full-size one where it was fired, with the stars' spot (`split.cpp`; error at full size, no telescope spread; with a spread of 2 pixels the order is the same):

| | Today | Layers | + rays' light laid | + rays' light, only where sure | + rays' columns laid |
|---|---|---|---|---|---|
| Broad dust: held | **.6** | 1.1 | .8 | .75 | 1.0 |
| 1.5, 6 px a frame, ahead | 2.2, 2.0, 2.4 | 1.5, 2.2, 1.7 | 1.5, 1.9, **1.2** | **1.4, 1.8**, 1.4 | 1.4, 2.2, 1.5 |
| Thin lanes: held | 8.7 | **3.2** | 8.8 | 7.4 | 3.3 |
| 1.5, 6 px a frame, ahead | 10.3, 14.5, 11.5 | **4.5, 5.5, 5.2** | 8.8, 12.0, 8.9 | 6.3, 6.8, 7.2 | **4.5, 5.5**, 5.3 |

  Laying down light brings back the error the layers remove: the mean of what noisy rays show is too bright. Laying down columns is safe and gains 0 to 10 %. So it does not land on today's march. It moves too: "no gain in motion" was true only without a history (ahead, broad dust: 1.7 to 1.2). Try again when the steps are fine enough for a ray to be right.
- **The layers are not better everywhere.** Held, in broad dust, the mean of 16 marches is nearer the truth (.6 against 1.1): averaging the column within a texel loses a little of its unevenness. In thin lanes the layers win by 2 to 3 times, in every view.

## Few rays (26 December, `node tools/reconstruct/rays.mjs`)

A made-up scene in a browser that draws in software: thin lanes before a sheet of light, small bright knots at a depth of their own, 40 % of grain in the column. Root mean square error in levels of 255, and in brackets what changes from one frame to the next beyond the exact picture. No time, no real galaxy.

| Move | Today | Layers, all rays | `one: 4` | `one: 8` |
|---|---|---|---|---|
| Held | 4.6 (0) | .8 (.2) | 1.4 (.2), 31 % of the rays | 2.0 (1.0), 18 % |
| Turn, .7 texels a frame | 4.0 (3.6) | 2.3 (2.9) | 3.2 (3.4), 31 % | the same as 4 |
| Look round, 5 texels a frame (30 degrees a second at 756 texels across) | 4.2 (6.3) | 3.0 (4.0) | 3.9 (5.6), 56 % | the same as 4 |
| Sideways, .5 texels | 4.3 (1.6) | 3.2 (1.2) | 4.0 (1.4), 31 % | 5.0 (1.8), 18 % |
| Ahead, .7 texels at the edge | 4.0 (1.5) | 2.0 (1.2) | 3.5 (1.6), 31 % | the same as 4 |
| Sideways and turning, 2 to 4 texels | 3.8 (4.9) | 3.3 (3.0) | 3.6 (3.9), 56 % | the same as 4 |

- A picture that moves over .6 texels a frame takes a quarter of its rays at least, over 2 texels half (`raysInMotion`). Without that rule the look round gave 4.9 (6.9) from a quarter and 7.2 (10.4), striped, from an eighth.
- The history is looked up by a sharp cubic. From the nearest sample a turn gave 3.8 (4.4), the slow move 3.8 (2.7), ahead 3.4 (3.0) with all rays.
- Clusters, regions and nebulae have a history of their own at their own depth. In their layer's they were dragged along with the dust.
- Light stays within 1.3 % of the exact picture, moving, stopping and still.
- New sky at the edge of a turn is soft for some frames.

## Order of landing

1. **Kept shells inside galaxies** (`?closure={"inside":true}`, off by default): most views then march little. Above a speed they step aside.
2. **Layers** (`?recon={"layers":true}`, off by default) wherever whole rays are marched: moving and still alike, in place of the tent and of the mean of 16. Then **TAA** with them.
3. **Random lights** through the layers, the cut above the speed where random loses.
4. **The larger size.** H only after the march's steps are finer.
5. **Neural**, only if it beats the layers.

A shell is a layer that lives long, so the savings of 1 and 2 must not be added up.

## Neural stage: design only

Nothing is built. It is worth building only where the layers are still wrong and noise is the reason.

- **What it must beat.** By the study above the layers leave 1 to 2 levels held and in slow moves. A net has room in three places: the first 1 to 4 frames after a cut or a newly seen edge; fast flight, where the history is short (5 to 20 levels, and crawling); and random lights there. Held and slow it must change nothing. It cannot mend steps that are too long: no ray saw the lane.
- **Place.** Between the layers' histories and their joining, in place of `shrink` and `soften`: the spatial help a texel gets when its history is short. The weight stays as now: the count of looks a texel has. A full history passes untouched, so nothing can jump when a move ends.
- **It gives weights, not colours.** For each layer a 3 x 3 kernel at two scales, positive and summing to 1, over the layers' own optical depth and light. So it cannot invent dust or shift a colour, and one net serves all wavelengths: its inputs are the depth and one brightness, scaled by the local mean, never the bands.
- **Inputs, 14 a texel at 1512 x 945:** optical depth and light by layer (8), looks held by layer (4), noise by layer as two numbers (near two, far two).
- **Size.** Work at a quarter size: 14 to 24 channels by a 2 x 2 fold, three steps of 3 x 3 by channel and 1 x 1 across, 24 channels, then the weights. COUNTED: about 5 400 numbers to learn, each used once a folded texel, 1.9 thousand million multiplications a frame. Plain WGSL, 16-bit floats where the device has them, 32-bit else. Its time is unknown until it runs; the 2.3 to 2.9 ms in the table above is an older estimate for another net.
- **Training data, from this engine.** Pairs of one frame's layered march with its history as it stood, and the answer: 256 marches at a quarter of the step. Moves of the bench, other seeds, other galaxy kinds, all bands' brightness ranges; whole seeds kept back for the test. COUNTED: 2 000 cuts of 128 x 128 texels come to about 1.5 GB. Made again when the march or the dust changes, for a net learns the noise of the march it saw.
- **The bar.** The same scenes as the layers, side by side with them: less error in the first four frames and in fast flight, no more change from frame to frame, no worse held. Else it does not land.

## Old verdicts that do not stand

- "Denoising failed" (exp/recon-v2): the filter was not recurrent. Void.
- "The stack changes nothing" (exp/recon-stack): it was held to 2 % of change. Void.
- exp/reblur: never failed; it was put aside. Its layers had less error than the frame of its day (5.0 against 11.2) but **more change from frame to frame** (4.4 against 3.1). The cause was the nearest stored sample; see *Few rays*.
- "Nothing wins" for the split blur: true for today's march alone, untested on a history.
- Still standing: history cannot repair a wrong step, and near dust in fast flight (27 to 55 px a frame at the Sun) has no history to use.
