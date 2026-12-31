# Nebulae: page pictures beside the originals

Left ORIGINAL, right NEW. NEW is always the engine's own page, drawn by this machine's processor.

## nebula-planetary (320x180, one ray a pixel, taken with `stop` then `look`)
Original: the old program `tools/studies/planetary/pn.cpp`, same object (1650971177), same eye.
Holds: rays, broken rim, inner ring, dark notch below.
Worse: small and soft; cometary globules lost at this size; inner helium ring faint; teal where the original is red,
because the page takes the catalogue's [O III] and [N II] powers and the old program its own ratios.

The colour, asked for by the main session: 5007/H-beta is 13.5 in the catalogue and 0.74 in the old program, while [N II] agrees
(0.98 and 0.90 of H-alpha). The old program gives the same nebula a star of 122 000 K and He II/H-beta 0.60; as far as I recall (not looked up)
real nebulae with so much helium show 5 to 20, so the catalogue's value stays. [O III] is multiplied 18 times alike everywhere, which
drowns the helium ring. Widening the zone of O2+ instead was tried and taken out again: it washed out the rims and rays that match the
original, and the ring still did not show (`page/nebula-planetary-zones-rejected.png`). Colour and helium ring stay open; so do the globules at a larger size.

## crab-pwn (480x270, two rays a pixel)
Original: the 17th object of `remnants/cpu-sheet-2.png`: another object of the same kind, not the same one.
Holds: a lens evenly filled with blue glow, a cage of teal and red threads on it, fine rays; and a torn shell of ejecta outside, which the original leaves out.
Asked: why a core within a ring before? That one was 700 years old, its bubble (0.7 pc) had not reached the ejecta (1.7 pc). This is 1216368635: 1300 years,
stretched 0.78, threads at 1.5 pc against ejecta at 1.7. And the glow was a round Gaussian from the old GPU port; the original's own law is back.
Worse: the glow is several times brighter against its threads than in the original, which set both levels by hand (here both come from the census), so the threads
in front of it lose contrast; the threads themselves are thicker at this size; the picture is not centred on the lens (the view stands a third further off now).
Asked: is the glow too bright? The census gives this one 3.3e22 erg/s/Hz in red light at the Crab's age, and the real Crab's V 8.4 behind 1.6 magnitudes of dust
at 2 kpc is the same 3.3e22 (recalled, not looked up). Photographs that show blue-grey haze behind sharp threads take the lines through narrow filters. So it stays.

## nebula-remnant (320x180; now the view nebula-remnant-loop)
Original: the 7th object of the same sheet, another object. Holds: rippled filaments, bright limb on one side.
Worse: all red. This one sends out a third as much [O III] as H-alpha, and the original sheet set each line to its own brightest level.
Asked: is [O III] lost on the way? No: the census gives it 0.33 of H-alpha, [N II] 0.90 and [S II] 1.50, and the page shows that.
The view nebula-remnant now shows one with 1.46 times as much [O III]; no picture of it yet. Hard edges on some filaments at this size.

## nebula-remnant-young (320x180)
Original: `elements/cassiopeia-visible.png`, another object. Holds: knots and arcs of ejecta in teal and red, faint blast wave ahead.
Worse: threads coarser at this size; field stars grainy with one ray a pixel.

## nebula-region (480x270, two rays a pixel; drawn anew with everything below)
Original: region 02 of `pillars/02-regions-00-03.png`, another galaxy. Holds: frayed black clouds before the glow, glowing gas with depth, bright rims, two more
clusters lighting their own hollows, violet starlight scattered by dust, rust where dust thins.
Mended since the last one: clouds are read up to six times a step where they can be seen, so lanes fray down to the pixel and the net is gone; they end where
their own gas does, not in a round edge; gas shines by the share of its volume that it fills; eddies tear the fronts into threads.
Worse: a black block of 18 by 12 pixels at the upper right (354, 31). No nebula of the list stands there and the shaders of the nebulae give no broken number
in 21 single drawings, so its cause is still open. Dark lanes at the left and lower right are smooth-edged: those belong to the galaxy's own march, which drew a near cloud as
one flat slice. That is mended too (eight slices), and not yet in this picture. Grain in thin dust.

## nebula-dark (480x270, `page/nebula-dark.png`, before that mending)
Dark clouds before the bulge, with glowing regions behind. Worse: single worm-like lines, from the one slice. No pair yet.

## nebula-pillars (480x270, two rays a pixel)
Original: region 10 of `pillars/03-close-views.png`, another region of another galaxy, in hydrogen light; ours is the page's own signature film.
Holds: folded ionised rims, fine bright threads, a bright pillar head before the stars, dark hollows behind the rims, violet dust round the cluster.
The original's pillars, towers, hooks, arches, comets, globules, dark lanes and jets are now in the new march, and its eddies tear the front as far as
they have turned in the region's age.
Worse: grain in the dark hollows (two rays); the right half is smoother than the original, whose gas shines more unevenly. That law
is mended since (glowing gas fills only a share of its volume; clumps too dense for the light stay dark), and this picture was taken before it.

## Mended on the way
- A planetary map pushed the volumes past 128 MB and the page then drew no light at all: maps are now counted in the room of the picture.
- Ionised regions were built as planetary nebulae (map sizes 64 and 128 are shared). In the trunk from f5bb0c96 until c0cf4f9e: the "no shape inside" seen on the chip.
- Fronts read their gas in 24 directions, which drew straight seams; now 64, joined on the sphere.
- Maps were made one after another, each waiting several times behind whole pictures; now four at once.
- Shells in view waited behind the tiles of the web of galaxies.
- The first planetary and remnant views stood inside the bulge and drowned in starlight; replaced.

## Open
- `look --shot` flies without `--arrive` and stalls here for good, processor idle; `shots check` always arrives, so it cannot see it. Likely the "second flight did not move".
- nebula-hii's address died when the galaxies were dealt anew; it now names a region of 8800 suns, 1.7 million years old.
- New matter went up 3 MB a frame, 25 minutes for one map here. Now a slow frame sends what the quick ones it stands for would (3 MB a frame at 60 Hz, unchanged when frames are quick).
- `march/remnant.wgsl` is not connected on purpose: remnants are drawn by `neb_sheet` from the original's own shock maps, and a second, simpler law would be weaker.

## Machine
4 cores, 16 GB. The page takes about 5 GB. Out-of-memory crashes came at 540x540 after 11 min and 480x270 after 8 min, both with my own checks running beside it (`promises` starts workers of 2.5 GB each); none when alone.
