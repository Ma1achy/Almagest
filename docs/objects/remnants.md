# Remnants, pulsar nebulae and wind bubbles as built

**Partly replaced by `variety.md`** (surroundings, which directions shine, step rules, counts).

Follows `dying-stars.md` (rules, sources, tags). Code: `physics/nebular/remnant.ts` (laws), `volume/remnants.ts` (where, how old, how bright), `volume/remnant-gpu.ts` and `remnant-build.wgsl` (maps), `remnant-march.wgsl` (light), `volume/remnant-map.ts` (CPU twin). Study and checks: `tools/remnants/`.

## Shape

1. A front starts small and is carried through the scene's own gas field. Pressure inside is even, so a direction moves at (density)^-1/2, settling over 6 % of the radius.
2. After each step every point sends out its own wavelet (Hopf and Lax's solution of the front equation). Bulges grow round and dents turn into sharp creases, as real fronts do. Nothing is drawn as a ball or a ring.
3. Wrinkles of the measured slope (amplitude 0.035-0.085 of the wavelength per object [A], round 0.05 [R]) are added at every scale, drawn out along the field.
4. The law sets the mean radius; the gas sets only the shape round it.

## Light

- A direction shines once it has met enough gas to cool (column over v^4.2). Only the 12-60 % of directions with the most gas do [A], fewer while the mean front is still too fast.
- Oxygen and hydrogen have patches of their own, and hydrogen lies a little behind.
- The map holds light per direction with a mean of exactly 1. The total comes from the shock law and is a number in the table row. A shell therefore gives the same light however it is folded.
- One sheet integral per side: a Gaussian layer over a piece of ray on which the distance to the front runs straight.
- Each side goes into the span's glow list at its own depth. The march's step loop is unchanged; dust between the two sides dims only the far one.
- Below 6 pixels in radius the sheet fades into a Gaussian of the same light, and at 3 it is gone.

## Kinds

| Kind | What shines |
|---|---|
| Old | cooling shocks: H-alpha with strong low ions, [O III] |
| Balmer | young or thin-gas shells: hydrogen only, where the gas ahead is partly neutral |
| Ejecta | two shells of cavity walls broken into knots |
| Threads | two nested nets of warped cell edges, and a smooth cloud inside |
| Wind, skin | a net of strands; an [O III] skin outside it |

## Not done

- Swept dust, X-ray and radio layers.
- Fast knots ahead of a young shell are in the CPU model only.
- The pulsar nebula's smooth light has the colour of young stars, a stand-in for its own power law.
- The share of explosions outside older cavities (0.45) is an assumption; the ones inside make no light at all.
- The warm smooth gas is taken as 0.3 of the disc's mean.
- Elliptical galaxies get none, because Type Ia are counted from core collapses.

## Checked

| Check | Result |
|---|---|
| Light drawn over light of the law, renderer's shaders, 12 shells of 6 kinds | 0.995-1.004 at 150-215 px radius, 0.984-1.008 at 7-11 px |
| Same, CPU twin | within 0.3 % down to 10 px across the radius, 1.1 % at 4 px |
| Cost per ray that meets a shell (CPU twin, both sides) | 15-22 places, 30-48 map reads on the mean, 155 at most; one read of the wrinkle tile per place near the front on top (not counted) |
| Milky Way scene | 1.77 core collapses a century, 616 cooled remnants, 407 wind bubbles |
| Full frame | one old remnant 340 pc above the disc, in software rendering |

The median diameter is 67 pc, against 45-48 in M31 and M33: many explosions fall in thin gas here. No graphics card was available, so no frame time was measured.
