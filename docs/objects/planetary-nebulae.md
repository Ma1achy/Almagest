# Planetary nebulae: how they are built

**Added to in `variety.md`**: one-sided winds, partner's rings, tails, thin shells, colour of [O III].

23 Dec 2026. Tags as in `dying-stars.md`: R read, S search extract, M measured here, A assumed, U unchecked.

## The object
One generator, twice: `tools/planetary/pn.cpp` (pictures at full detail) and `src/photometric/physics/planetary/shape.ts` (maps for the march). Same hash, noise, draws and formulas; a unit test holds their densities together to 1e-5.

1. **Surfaces.** The slow wind's density law gives round, elliptical and bipolar shells; pairs of lobes give multipolar and narrow bipolar ones; turning the axis with radius gives point symmetry. One to three shells per object.
2. **Gas.** A bright uneven rim, a thick body behind it, thin gas inside, a slow wind with rings outside. Eddies displace it, then clumps, threads and large-scale lumps change its density. Older ones are pushed by the gas they move through.
3. **Light.** Each direction spends the star's photons on the gas it meets. The ratio of light left to density decides the ion, so He II, [O III], hydrogen and [N II] + [S II] come out in order by themselves, and dense clumps cast shadows. A tenth of the light reaches shadows from the gas around.
4. **Only in pn.cpp:** globules with tails, thin jets, dust in the neutral gas, He II's own colour, the outer halo beyond the grid. The renderer's maps have none of these.

[N II] lies beyond [O III] in about two thirds of directions for nebulae that use up their light (M). In thinner ones it sits in clumps at any depth.

## The population (`population.ts`)
- 4.1e-7 per solar mass of stars: 20,500 for the scene's Milky Way of 5.0e10 Msun (M); the notes give 24,000 +- 4000.
- Radii even from 0.04 to 0.9 pc; heights 285 pc bipolar, 424 pc others; the bulge share in a Hernquist profile cut at one disc length (A).
- H-alpha from the brightness-radius law, with its scatter. [N II]/H-alpha about 0.45, bipolar 1.1 (A). Star light 8 Lsun in red, falling to 0.4 (A).
- **[O III] cut-off, M31 only: M* = -4.47** (2.3e36 erg/s), from M31's own apparent cut-off 20.17 (Ciardullo 1989) and 20.2 +- 0.1 (Merrett 2006) (S), 773 kpc and 0.21 mag of foreground (U). The usual -4.54 is a multi-galaxy fit. arXiv was closed to this machine, so Bhattacharya 2019's own M31 fit is **not checked**; its slope, 0.307, is the one in `dying-stars.md`.
- Brightness in [O III] follows that function over 8 mag (A), ranked by hydrogen brightness. The oldest then have [O III]/H-beta of about 2, lower than most real ones: the two measured laws do not agree there.

## In the march
A nebula is a prim (`VtPrimKind.PN`) on the octree's nodes. It is far smaller than any structure in the disc's dust, so its light joins the ray at its own depth and the main march takes no extra step for it. `shaders/photometric/volume/pn-march.wgsl`:

| On the screen | Drawn as | Cost for a ray that meets it |
|---|---|---|
| radius under 3 pixels | Gaussian of the same light, closed form | 4 exponentials, no reads |
| 3 to 6 | both, blended | sum of the two |
| over 6, no map yet or no room | even thick shell, closed form | 2 square roots, no reads |
| over 6, with a map | 4 to 40 steps through the map | 2 reads a step, 3 when a texel is wider than about 2.5 pixels: 8 to 120 |

A ray that misses pays three table rows less one sphere test. Steps are 1.5 pixels or 0.03 of the map's radius, whichever is longer. The map is not in closed form along the ray: a cumulative table lost too much precision in 16-bit floats.

- **Choice.** The 1024 brightest from the eye get their own prim; the rest are summed in up to 512 groups, so no light is dropped. The choice is made again when the eye has moved a tenth of the way to the nearest.
- **Maps.** One of 160 x 160 directions x 60 radii and five of 96 x 96 x 40, in a third layer of the H II atlas (+32 MB). Built in a worker: 1 to 6 s.
- **Attachment.** Light blurred over a pixel can cross into the next node, so these prims attach 0.17 of a node's edge further out. H II regions do not do this and may lose a little light at node edges when far away (inferred from the code, not measured).

## Checked in real frames
Software graphics, 256 x 256, Milky Way scene, 23 Dec 2026:
- One elliptical nebula at 1, 5 and 30 times the field of view (map, map, Gaussian): total light within 0.6 % in every band (M).
- A round, an elliptical and a bipolar one draw as shells with layers, halo and star. At the bipolar one's waist the map's cells show as a few blobs.
- Speed on a graphics card is **not measured**, nor flying past one while its map is being built.
