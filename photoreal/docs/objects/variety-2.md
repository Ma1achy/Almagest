# Variety, second pass: colour from the physics, broken shells, and what a ray costs

23 Dec 2026. Follows `variety.md` (shapes and their causes), `remnants.md`, `planetary-nebulae.md`, `dying-stars.md`.
Tags: **S** only a search extract of the source was open to this job, **M** measured or computed here, **A** assumed, **P** typed from memory.
No paper, survey or image host could be opened from this machine, so nothing below is READ and no real picture was compared side by side: "like the Crescent" means like the published descriptions of it. Nothing was fitted to a held-out galaxy.

## 1. What was wrong, and the cause that was fixed

| Seen in the last sheets | Cause | Now |
|---|---|---|
| Every object pink and teal | one fixed mix of lines per tag; red lines were fitted to the screen by adding white, which turns them pink | three light channels per direction, their ratios from a shock table; line colours keep their hue |
| Remnants wrapped in cling film | brightness taken from creases of seven octaves of even noise | no crease light; strands drawn out 9 to 17 times along a bent axis, in some places only |
| Radial feathers and sunbursts | patterns laid out per angle, so a wall running outward stretches them; fronts pinned at the steepest lean the map can hold shone at full strength | patterns live in space; the light uses the shock's speed square to the front; pinned walls hardly shine |
| Bubbles like onions | five nets of threads over the whole face | clumps that lag behind the shell with the sheet running back round them, a few long rims, a smooth skin outside, swollen over the gaps |
| Bows all one bow | Wilkin's curve, same net on it | two layers (smooth outer shock, breaking inner one), wider or narrower, lopsided by the gas's own slope |
| Planetary nebulae: clean edges, soft insides | shell ends at one radius, globules smeared over grid cells | ragged ends, bodies that thin outward, rays, globules drawn at the picture's own scale |

## 2. Colour

**What there is to vary.** A camera sees these lines in few places: 656-673 and 630 nm (red), 501 (blue-green), 486 and 434 (hydrogen's blue), 469 (He II, blue). So a true-colour remnant can be deep red, pink, blue-green, or their mixture, which is a pale grey-pink. It can never be yellow or violet. The ratios decide which, and they are computed.

**The shock table** (`tools/shocks/shock.py` to `physics/data/shock-lines.json`). Published tables (MAPPINGS III, Raymond 1979) could not be opened, so the shock is computed: gas behind the jump cools at even pressure, H, He, C, N, O, Ne and S are ionised and recombine out of balance, and lines use PyNeb's atomic data. A warm tail kept ionised by the shock's own ultraviolet follows; it fills at the recombination time. Its H-beta is what the total of Dopita & Sutherland (1996) leaves.

| Check | Published | Ours (M) |
|---|---|---|
| [O III] 5007 over H-beta, complete shock at 125 and 150 km/s | 1.19, 1.25: a table row whose columns had no headings, order assumed (Allen 2008, S) | 1.4 (at 120), 1.0 |
| the same at 100 km/s | 3.19 (S, as above) | 1.8: too low |
| [O III] pair, [O II] 3727 over H-beta, whole Cygnus Loop | 2.98, 10.4 (LAMOST, 2004.09030, S) | 2.1, 7.7 at 110 km/s, solar abundances |
| [N II] pair and [S II] pair over H-alpha there | 0.8-1.5 and 0.57-1.64 (S) | 0.94 and 1.35 |
| [O III] over H-beta in unfinished shocks | above 40, past 100 in places (S) | 47 at nine tenths of the hot zone |

Trust it to a factor 1.5 to 2. Typed rates are P; they put O II, O III and O IV at their usual temperatures, which is tested. Missing: the light of the gas ahead of shocks faster than about 170 km/s, so fast finished shocks have too little [O III]; grains; magnetic precursors.

**Per direction** the build reads the table at that direction's own speed and its own column over the cooling column. Consequences, none drawn by hand:
- just hit: blue-green alone; half cooled: pale; finished: red with a little blue-green; slower than 70 km/s: red alone;
- gas swept while the front was still fast no longer counts as column (it is too hot to cool now), so fronts that have just met a wall are the blue-green ones;
- fast and thin: hydrogen alone (pink, since H-beta and H-gamma come with it);
- nitrogen follows the scene's own metal gradient, and rises near heavy stars that shed their skin [A].

**Ejecta** hold no hydrogen: [O III] against red [S II] + [O I], from 0.15 to 1.65 by the star's mass [P]. The Crab-like nets have the Crab's ratios ([O III] 7-10 of H-beta S; red low ions about 3 of H-alpha P).
**Wind shells** are lit by their star: [N II] over H-alpha 0.35 to 2.5 [P], low ions in the hearts of clumps, [O III] on their thin outsides and in the skin (NGC 6888: filaments in [N II] and H-alpha inside a thin [O III] skin, S).

**Planetary nebulae.** One number now sets the layers: the star's temperature, 28 kK in small ones rising to 90-220 kK [A]. It gives the photons above 24.6 and 54.4 eV (black body) and the gas temperature, 7500 to 13800 K [A]. Cool stars make red nebulae with a small pale core, hot ones blue-green with a He II heart. Low ions take over where the star's light runs out: 88 % of the [N II] light lies in directions where it is farther out than the [O III] (M). The unit test used to count directions; it now weighs them by [N II] light, because directions that let the starlight out hold hardly any.

**Dust in front** is the scene's own gas along 800 pc towards the viewer (remnants, bubbles), 20 x 20 sight lines per picture; planetary nebulae draw one A_V per object, median 0.8 [A]. Each line is dimmed at its own wavelength.

**Pictures.** `develop.py`: true colour through the CIE observer, hue kept in Oklab; beside it the narrowband palette ([N II] + [S II] gold, H-alpha green held back, [O III] blue).

## 3. Strands

A cooled front is squeezed until its field holds it, sqrt(2) v / v_A times; the layer is R / 3 over that, and it folds with waves of about eight layers [A; simulations give several layer widths, S]. So the ripple size is 2.6 R over the squeeze, 0.05 to 0.32 R: fine for fast shocks in dense gas, broad for slow ones in thin gas. Four families of strands lean a little against each other and braid; each strand is bright for a while and then lost; a broad mask leaves some of the sheet smooth. Sharp filaments still come from the sheet seen edge-on, as in the Cygnus Loop ("filaments" edge-on, "diffuse" face-on, S).

Brightness follows ram pressure: n v^2.41 at the speed square to the front, times 1 / cos for the leaning area.

## 4. Wind shells and bows

Clumps at two scales, up to 5 % behind the shell; the sheet between them bulges by 5 % where the wind has broken through, and the skin by 10 % over the same gaps. Filaments lie across the way to the star (S). Bows: patterns are laid out in space, drawn out along the flow, and grow stronger the farther back; few real bows show the ideal curve (S).

## 5. X-ray and radio (`tools/variety/bands.py`)

From the same front: shocked gas with density (r/R)^9 at even pressure; none where the shell has cooled, whose inside keeps the heat of a 300 km/s front (hence old, centre-filled ones); ejecta between the reverse shock and 0.93 R (Tycho, S), silicon outside, iron inside; an X-ray synchrotron rim 1-3 % thick where the front is above some 2000 km/s, on two caps for Type Ia; a thicker radio layer, brightest across the field and behind cooled fronts. Band strengths are shapes, not a plasma code [A]. CPU only.

## 6. Rounds

Sheets of 100 seeds in the order the scene draws them, none picked, on the branch `cloud/variety-2-images`: remnants four times, bubbles and planetary nebulae twice (rounds 2 and 4). Close-ups at 900 to 1000 pixels in the earlier rounds, thirteen at 1600 in the last. That is fewer than the brief asked for: four full rounds for remnants only.

| Round | Worst faults seen | Fixed by |
|---|---|---|
| 1 | reds pink; everything finished cooling; strands like wood grain; smeared radial walls | hue-keeping line colours; column forgets what was swept fast; stretched folds in a bent frame; speed square to the front |
| 2 | wall cut emptied nine remnants; grain like leopard spots; sunbursts in bubbles; clean bubbles crumbed all over; rings with red beams | only fronts held at the limit are cut; grain tied to roughness; patterns laid out in space; whole shells smooth; rings end |
| 3 | dim frames set by one knot; soft patches; false specks from long steps | exposure between two levels; stronger, warped fine clumps; section 7 |
| 4 | comb texture of the front's own grid, up close | front read with its four neighbours (after the round 4 sheets; the 1600 px pictures have it) |

**The weakest tenth of the last sheets** (index in the sheet).

| Seeds | Why weak | State |
|---|---|---|
| remnants 38, 48, 64, 95 | seen along walls that lean as far as one radius per direction allows; brushed look | dimmed, not cured: needs a second sheet for the part behind an obstacle |
| 81, 98 | few patches lit, so little shape | true to the law; no fix |
| 58 | a fast shell with a few cooled knots 100 times brighter than its limb | true to the law; needs a longer exposure |
| 85 | hydrogen-only shell bright all over instead of at the rim | front partly neutral everywhere at 5 atoms per cm3; the neutral share should come from the gas maps |
| 88, 96 | a neighbour ten times nearer the frame than its own map was made for | in the renderer it would get a larger map |
| bubbles and nebulae | see the README of the images branch | - |

## 7. What a ray costs

Counted in the shaders themselves (software WebGPU), three remnants larger than the view (radius about 640 pixels in a 700-pixel frame, 512 map), rays that meet a shell, both sides. Counts, not timings: no graphics card was here.

| | Before | Now | Finest steps |
|---|---|---|---|
| Reads per ray, mean / 95 % | 80 / 108 | 57 / 76 | 148 / 194 |
| Places looked at | 35 | 28 | 64 |
| Pieces whose light is worked out | 32 | 3.2 | 5 |
| Operations, estimated from those | about 8000 | about 3700 | - |
| Light over the finest steps' | not comparable | 1.007 | 1 |
| Mean difference per pixel from the finest steps, after a blur of 1.2 pixels | not comparable | 18 % | 0 |

The brief's 40 reads and 7000 operations were the CPU twin's at a smaller size. **Operations are halved; reads fell by 30 %; the budget (a third) is not met.**

What did it:
- *Steps bounded by the front's steepest lean and the ray's angle to the radius*, not by a fixed 0.45 of the gap.
- *No light away from the front*: two comparisons replace four error functions.
- *The plain read before the smooth one is skipped* where the last place was already close.
- *The fourth map channel*: the spread of radii at coarse levels now comes from a formula, which made room for the red low ions. Three light channels cost no memory and no read.

Tried and dropped: reading the light at the crossing itself (worse: fine folds cross several times there); skipping dark parts by one coarse read (no gain: they still hold faint light, and a higher threshold erases hydrogen-only limbs); bolder steps (52 reads, but a third more error).
To reach the budget: hold the crossing from the last frame and refine it (2 to 4 places a side), or keep the shape alone at twice the detail in one channel, so that one plain read replaces the four smooth ones (about 35 reads, 4 MB more for the two largest shells) [A].

The build reads the front nine times per map texel instead of once, all from its own buffer, and no more gas. Planetary nebulae cost the same, except where faint lobes reach far: steps are now sized by where the light is, still at most 40.

## 8. What we must build

| Piece | Have | Missing | Cost | Needs |
|---|---|---|---|---|
| Crossing kept from the last frame | `remnant-march.wgsl` rm_side | a small screen buffer of depth and shell row | 2 to 4 places a side instead of 14 | motion vectors |
| Shape at twice the detail | one map, four channels | a one-channel map beside it | +4 MB, -20 reads | a second binding |
| Second sheet behind an obstacle | one radius per direction | a front that folds over | one more map per shell | - |
| X-ray and radio in the march | `tools/variety/bands.py` | the hot inside as a volume, two more colour rows | about 20 steps a ray in those bands only | a plasma code's table |
| He II as its own colour row | `pn.cpp`, `shape.ts` (4th channel) | one row in the frame block | none per ray | - |
| Globules and jets of planetary nebulae | `pn.cpp` | a list of a few thousand points drawn as sprites | per pixel they cover | the point pass |
| Light of the gas ahead of fast shocks | - | a photo-ionised layer in `shock.py` | none | - |

Order: the crossing from the last frame, He II's row, the second sheet, then the bands.

## 9. What still gives it away

- **Walls look brushed** where the front leans at its limit (about one remnant in fifteen).
- **Strands stop too softly.** Real ones are far thinner than ours: 0.0003 of the radius in the Cygnus Loop, two pixels here.
- **Patches have airbrushed ends** where cooling fades out over a broad range of columns.
- **All reds are alike.** [N II], [S II] and [O I] ride in one channel with one mix, and a camera hardly tells them apart anyway; the narrowband palette would.
- **He II shows only as a cooler tint** in the hottest nebulae; a camera sees it next to [O III] and hydrogen.
- **No dust inside remnants**, and none swept up. In planetary nebulae only the waist ring and globules are dark.
- **Bow shocks** still share one outline family, and their noses can ripple too much.
- **A few round planetary nebulae** are still evenly filled; halo arcs exist but are too faint to see without a stretch.
- **Globules have one shape** at different sizes.
- The shock table is our own approximation with typed rates, checked against search extracts only. X-ray colours are shapes, not spectra.
- Far-off planetary nebulae with long faint lobes flicker by about a tenth at 24 pixels across until frames add up.
- Shares marked A are guesses.

## 10. Sources new to this note

All S. Shock lines: Allen 2008 (0805.0204); Jin & Raymond 2025 (2507.03225); Raymond 1979; Shull & McKee 1979; LAMOST Cygnus Loop (2004.09030); Hester 1994 (Balmer limb of the Cygnus Loop); Long, M83 remnants (1703.03068). Shapes: Levenson & Graham (astro-ph/0106378); Blair 1999 (astro-ph/9906015); Raymond (2010.12911); S147 with LAMOST (1804.10989); thin-shell instabilities (1512.02037). Ejecta: Cas A knots (2305.04484, 1512.05049); 1E 0102 (astro-ph/0601543); G292 (astro-ph/0508309); Crab (1212.5642, 1501.01510). Bubbles: Moore 2000 (astro-ph/0003053); Fernandez-Martin 2012 (1204.5742); Garcia-Segura 1996 and Chandra on NGC 6888 (1310.2801); Bubble Nebula (2003.06371); zeta Oph (2203.06331); bow-shock catalogue (1609.02204). Planetary nebulae: Wesson 2024 (2308.09027); Reid & Parker 2010 (0911.3689); NGC 7009 (astro-ph/0307265); haloes (astro-ph/0506300). X-ray: Tycho rims (1509.00877, astro-ph/0507478); SN 1006 (0906.3944). True colour: ClarkVision's notes on camera response.

**Downloads to ask for:** the MAPPINGS III tables (cds.unistra.fr/~allen/shock_library); Table 4 of Jin & Raymond 2025; the LAMOST Cygnus Loop table; Table A.1 of the 2026 X-shooter study of NGC 7009's knots. All need arXiv or CDS opened in the network settings.
