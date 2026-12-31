# Nebulae: page pictures beside the originals

Left ORIGINAL, right NEW. NEW is always the engine's own page, drawn by this machine's processor.

## nebula-planetary (320x180, one ray a pixel, taken with `stop` then `look`)
Original: the old program `tools/studies/planetary/pn.cpp`, same object (1650971177), same eye.
Holds: rays, broken rim, inner ring, dark notch below.
Worse: small and soft; cometary globules lost at this size; inner helium ring faint; teal where the original is red,
because the page takes the catalogue's [O III] and [N II] powers and the old program its own ratios.

## Mended on the way
- A planetary map pushed the volumes past 128 MB and the page then drew no light at all: maps are now counted in the room of the picture.
- Ionised regions were built as planetary nebulae (map sizes 64 and 128 are shared). In the trunk from f5bb0c96 until c0cf4f9e: the "no shape inside" seen on the chip.
- Shells in view waited behind the tiles of the web of galaxies.
- The first planetary and remnant views stood inside the bulge and drowned in starlight; replaced.

## Open
- `look --shot` flies without `--arrive` and stalls here for good, processor idle; `shots check` always arrives, so it cannot see it. Likely the "second flight did not move".
- nebula-dark: the census's dark clouds and the clouds that the march draws are two lists. The addressed cloud is not drawn.
- nebula-remnant, nebula-hii: no pair yet.
- `march/remnant.wgsl` is not connected on purpose: remnants are drawn by `neb_sheet` from the original's own shock maps, and a second, simpler law would be weaker.

## Machine
4 cores, 16 GB. The page takes about 5 GB. Out-of-memory crashes came at 540x540 after 11 min and 480x270 after 8 min, both with my own checks running beside it (`promises` starts workers of 2.5 GB each); none when alone.
