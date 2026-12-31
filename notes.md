# Woods: page pictures beside the originals

ORIGINAL left, NEW right. The new side is the engine's own page (`--page bare`), drawn by a processor.

## rainforest

Commit 3726124cd, drawn at 480x300 and enlarged, about 14 minutes after the start, one ray a pixel, not settled.

**It does not hold beside the original yet.** What is right: the wood is green, by day and against the light; no ball and no diamond is left; crowns have a broken outline at every distance; the same trunks lean at the same places; distance fades.

What falls short, worst first:

1. The flowers, tall blades and ferns of the foreground are missing. The laws place them (some 4,000 plants within 12 m, among them 220 heliconias, made in half a second), but the page never asked for their program. Why is not known yet.
2. Trunks are still far too dark, some of them black. The light that goes about under the crowns is back, but stems stand where the wood leaves less than a tenth of the sky open.
3. Haze is thin and grey; the original's is thick and green, with shafts of sun.
4. Leaves are large flat pieces: the crowns stand in their first form, whole sprays, while finer ones are made.
5. White lines on the ground: they are the surface roots of the trees. Their corners had a flat quarter of pale lichen. Mended in 37ba57f62, after this picture.
6. Pale blue edges on leaves and twigs seen aslant: they mirror a sky that the wood hides.
7. Edges are jagged: one ray a pixel at a small size.

How it was made: the programs for grainy ground (`Ground relief grains`, `Ground soil shading grains`) were refused by the script that took the picture. With them the graphics process passes 10.6 GB and is killed, twice today. The page then draws that ground by its far program. Do not judge the ground here.

## rainforest-crowns (page pictures, BEFORE left, AFTER right)

Same view, size and seed. Left commit 587f895fb, right 3726124cd.

What put balls and diamonds there: matter that had not come. They were the coarsest form of a tree and of a far tree, the only one that needs nothing made, and it stood until the grown crown was ready; the pictures were taken before that. Nothing measured yet says whether angular size or room also held finer forms back.

The coarsest form is now laid from the species' own outline: lobed, a quarter of the sprays within, with the leaf, light and depth of the grown crown.

## one-leaf (a computed chart, not a page picture)

One mahogany leaf in plain sunlight, shown on it and behind it, at three times its brightness so that it can be judged. Left the original's own leaf colour, then what the page made of it before and after commit 193fc09fb. The shape is drawn for the chart alone; the colours are the page's numbers.

Cause: neither wrong wavelengths nor a wrong leaf. A thin sheet was drawn from the mean loss over a band of the eye and not from the mean of its light.

Still short: the leaf is a little yellower and darker than the original (0.064, 0.100, 0.011 beside 0.075, 0.114, 0.023), and passes less green (0.041 beside 0.058).

## What stops larger pictures

Machine: 4 cores, 16 GB, SwiftShader. At 480x300, one new frame comes every one to two minutes once the trees stand. Earlier runs ended when the graphics process passed 10 GB while compiling; see the commits on `cloud/look-woods`.
