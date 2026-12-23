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

**Planetary nebulae.** One number now sets the layers: the star's temperature, 28 kK in small ones rising to 90-220 kK [A]. It gives the photons above 24.6 and 54.4 eV (black body) and the gas temperature, 7500 to 13800 K [A]. Cool stars make red nebulae with a small pale core, hot ones blue-green with a He II heart. Low ions take over where the star's light runs out: 95 % of the [N II] light lies in directions where it is farther out than the [O III] (M). The unit test used to count directions; it now weighs them by [N II] light, because directions that let the starlight out hold hardly any.

**Dust in front** is the scene's own gas along 800 pc towards the viewer (remnants, bubbles), 20 x 20 sight lines per picture; planetary nebulae draw one A_V per object, median 0.8 [A]. Each line is dimmed at its own wavelength.

**Pictures.** `develop.py`: true colour through the CIE observer, hue kept in Oklab; beside it the narrowband palette ([N II] + [S II] gold, H-alpha green held back, [O III] blue).

## 3. Strands

A cooled front is squeezed until its field holds it, sqrt(2) v / v_A times; the layer is R / 3 over that, and it folds with waves of about eight layers [A; simulations give several layer widths, S]. So the ripple size is 2.6 R over the squeeze, 0.05 to 0.32 R: fine for fast shocks in dense gas, broad for slow ones in thin gas. Four families of strands lean a little against each other and braid; each strand is bright for a while and then lost; a broad mask leaves some of the sheet smooth. Sharp filaments still come from the sheet seen edge-on, as in the Cygnus Loop ("filaments" edge-on, "diffuse" face-on, S).

Brightness follows ram pressure: n v^2.41 at the speed square to the front, times 1 / cos for the leaning area.

## 4. Wind shells and bows

Clumps at two scales, up to 5 % behind the shell; the sheet between them bulges by 5 % where the wind has broken through, and the skin by 10 % over the same gaps. Filaments lie across the way to the star (S). Bows: patterns are laid out in space, drawn out along the flow, and grow stronger the farther back; few real bows show the ideal curve (S).

## 5. X-ray and radio (`tools/variety/bands.py`)

From the same front: shocked gas with density (r/R)^9 at even pressure; none where the shell has cooled, whose inside keeps the heat of a 300 km/s front (hence old, centre-filled ones); ejecta between the reverse shock and 0.93 R (Tycho, S), silicon outside, iron inside; an X-ray synchrotron rim 1-3 % thick where the front is above some 2000 km/s, on two caps for Type Ia; a thicker radio layer, brightest across the field and behind cooled fronts. Band strengths are shapes, not a plasma code [A]. CPU only.

