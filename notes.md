# Woods: page pictures beside the originals

ORIGINAL left, NEW right. The new side is the engine's own page (`--page bare`), drawn by a processor.

## rainforest

Page picture, drawn at 480x300 and enlarged, about 13 minutes after the start, one ray a pixel, not settled. **It does not hold beside the original yet.** Right: undergrowth stands where the original has it, stems are pale and lit, sun falls through the leaves onto the floor, no ball and no diamond.

Answers to the five questions:

1. **The white line over the ground: missing ground. One cause is mended, a second is not named yet.** Its colour is one even (84, 98, 125): the sky and the mist seen through pixels where no ground was drawn. Its edge follows the height of the ground like a shore.
   - First cause, mine and mended: the engine's program for the light of grainy soil needs more than 10.6 GB on this machine and kills the page, so the script that takes my pictures puts the program for layered soil in its place, and that one threw away every grainy pixel. `pairs/ground-holes.jpg` shows it before the sky and the wood come in: left the holes, black; right the same ground after the script was mended.
   - It is not the whole answer, as I wrote here first. With the script mended the ground was whole until the wood came, and then the holes came back for several frames, wider than before, and shrank again about 36 minutes after the start. It happens while finer pages of ground arrive. That was before the ground changes of `pr/bones-2` at ae3f14c93; the next picture has them.
   - Grainy soil is painted by the law of layered soil on these pictures, too dark and too smooth. Only a machine with more memory can show its own.
   - Explanations of mine that were wrong: the roots of the trees (commit 37ba57f62), and soil that the script refused. Two real faults were found on the way and are mended: thin wood had a flat quarter of pale lichen, and rough bark mirrored 27 % of the sky when seen aslant (now 4 %).
2. **Leaf size: the budget of triangles chose the coarse form.** At 15 m the law asks for leaf level 6. It was refused: the allowed error had been raised from 1 to 16 pixels, because 24,000 far crowns drew all of their 600 sprays at every level (18.6 million triangles at one pixel), and because every tree within its own height of the eye was asked for its finest leaves, whole (another 18.8 million). Both are mended. At an error of 2 pixels the picture now needs 8 million triangles instead of 47 million; the budget is 3 million, so the error still goes up. The largest cost left was herbs, 3.9 million; they have a middle form since b3a4a75f7, not yet in this picture.
3. **Light under the crowns.** Worked back from the original's PNG through its own film and meter, its wood is about 1/500 of a white sheet in the open, uncertain by one and a half stops. Our law gives about 1/150 where a tenth of the sky is open. The wood is not darker in light than the original's. It is darker in exposure: the original's meter lifts it to a median of 0.097, the page leaves it near 0.02. That is the camera's meter, which I have not touched.
4. **Undergrowth: never asked for.** The page took the eye for 228 m above the ground, because it learnt the height of a place only from a whole globe of pages that is no longer stored. Every layer that reaches less far had no cell: herbs, litter, saplings, logs. Before: 0 herbs of 8,431 beds and trees. After (21a64c320): 925 beds of herbs and 7,200 more saplings and logs near the eye, 391 beds with 24,490 plants in the picture. This held for every living place, not for this view alone.
5. **Bark.** Its colour is right in numbers (kapok returns 0.25, 0.24, 0.22). It was black because the light that goes about under the crowns had been lost, and is pale now. It is still smooth: the stem is drawn in its coarsest form here, four sides.

## Which form is drawn, which was asked for

Heliconia (the red flower), leaves of trees and trunks at three distances. "One pixel" is the level the size on screen asks for, "budget" the level left after the triangles are shared out, 0 is the coarsest and 5 or 6 the finest here.

| Distance | What | One pixel | Budget | Drawn at 11 min, before | Drawn at 12 min, after (741b948b8) |
|---|---|---|---|---|---|
| 2 m | flower | 5 | 5 | 1, waiting | 5, there |
| 5 m | flower | 3 | 3 | 1, waiting | 5, there |
| 20 m | flower | 5 | 1 to 5 | 1, waiting | 115 of 219 wait at 1, the rest are there |
| 2 m | trunk | 5 to 6 | 3 to 5 | 1, waiting | set back |
| 20 m | leaves | 4 to 5 | 4 to 5 | 0, waiting | 219 set back at 0, 104 in the making |

The finer form was asked for every time. It had not come: two workers make everything beside a picture that the processor draws. "Set back" was a fault: a job that took more than 20 seconds was given up, and near trees take longer than that here. They now have five minutes. Since then the leaning tree of the original stands in its place and the crowns are fine leaves, after about 36 minutes; its bark is still smooth.

Flowers that turned into orange discs later on were a fault of the middle form of a herb: it kept a few petals of a whole spike and blew them up to its area. Mended, not yet in a picture.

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
