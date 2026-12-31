# Woods: page pictures beside the originals

ORIGINAL left, NEW right. The new side is the engine's own page (`--page bare`), drawn by a processor.

## rainforest

Page picture, drawn at 480x300 and enlarged, about 13 minutes after the start, one ray a pixel, not settled. **It does not hold beside the original yet.** Right: undergrowth stands where the original has it, stems are pale and lit, sun falls through the leaves onto the floor, no ball and no diamond.

Answers to the five questions:

1. **The white line over the ground: a hole made by the script that takes my pictures, not by the engine.** The engine's program for the light of grainy soil needs more than 10.6 GB on this machine and kills the page, so the script puts the program for layered soil in its place. That program throws away every pixel whose soil is not layered. Grainy soil was therefore not drawn at all, and the sky and the mist stood in the hole: one even colour, (84, 98, 125), wherever grainy soil lay. `pairs/ground-holes.jpg` shows it before the sky and the wood come in: left the holes, black; right the same ground after the script was mended to take grainy soil too. What this proves is the cause of the line. It does not prove the look of grainy soil: on these pictures it is still painted by the law of layered soil, too dark and too smooth, and only a machine with more memory can show its own.
   Three explanations I gave before were wrong: the roots of the trees (commit 37ba57f62), soil that the script refused (an earlier note here), and the claim that another program had already cleared the lines. Two real faults were found on the way and are mended: thin wood had a flat quarter of pale lichen, and rough bark mirrored 27 % of the sky when seen aslant (now 4 %).
2. **Leaf size: the budget of triangles chose the coarse form.** At 15 m the law asks for leaf level 6. It was refused: the allowed error had been raised from 1 to 16 pixels, because 24,000 far crowns drew all of their 600 sprays at every level (18.6 million triangles at one pixel), and because every tree within its own height of the eye was asked for its finest leaves, whole (another 18.8 million). Both are mended. At an error of 2 pixels the picture now needs 8 million triangles instead of 47 million; the budget is 3 million, so the error still goes up. The largest cost left was herbs, 3.9 million; they have a middle form since b3a4a75f7, not yet in this picture.
3. **Light under the crowns.** Worked back from the original's PNG through its own film and meter, its wood is about 1/500 of a white sheet in the open, uncertain by one and a half stops. Our law gives about 1/150 where a tenth of the sky is open. The wood is not darker in light than the original's. It is darker in exposure: the original's meter lifts it to a median of 0.097, the page leaves it near 0.02. That is the camera's meter, which I have not touched.
4. **Undergrowth: never asked for.** The page took the eye for 228 m above the ground, because it learnt the height of a place only from a whole globe of pages that is no longer stored. Every layer that reaches less far had no cell: herbs, litter, saplings, logs. Before: 0 herbs of 8,431 beds and trees. After (21a64c320): 925 beds of herbs and 7,200 more saplings and logs near the eye, 391 beds with 24,490 plants in the picture. This held for every living place, not for this view alone.
5. **Bark.** Its colour is right in numbers (kapok returns 0.25, 0.24, 0.22). It was black because the light that goes about under the crowns had been lost, and is pale now. It is still smooth: the stem is drawn in its coarsest form here, four sides.

Also open: flowers in their first form are orange spikes, the original's are red with five petals.

**Mist as a pass of its own.** It can be a volume of the one march, and should be. One thing is missing for it: a part that joins the march (`BodyShaderPart`) may bring rows, but no texture, and the shafts of sun need the sun's view of the leaves (`Things shade`, a depth texture). The march and its bindings are in `render/picture`, which I am not to change. If its owner lets a part name that texture, `mistAlong` in `things/mist/march.wgsl` moves over as it is and the pass goes.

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
