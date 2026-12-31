# Woods: page pictures beside the originals

ORIGINAL left, NEW right. The new side is the engine's own page (`--page bare`), drawn by a processor.

## rainforest

Commit a98999a29, drawn at 480x300 and enlarged, about 17 minutes after the start, one ray a pixel, not settled.

**It does not hold beside the original.** What is right: trees stand where the place's laws put them, trunks lean and fork, the canopy closes overhead.

What falls short, worst first:

1. Leaves are red-brown; the original is green. The leaf material itself is right (mahogany returns 0.065, 0.096, 0.011 in red, green, blue through the page's eye bands). Through the Hubble bands, the default before a camera is chosen, the same leaf returns 0.70 in red. Whether the page used those is being checked.
2. Trunks are almost black, with no bark to be seen.
3. No mist, no shafts of light, so no depth.
4. Far trees are balls and diamonds, their first rough form. Finer forms were still being made.
5. The flowers and broad leaves of the foreground are missing.
6. Edges are jagged: one ray a pixel at a small size.

How it was made: the programs for grainy ground (`Ground relief grains`, `Ground soil shading grains`) were refused by the script that took the picture, because the second alone took more than 6 GB to compile on this machine of 16 GB. The page then draws that ground by its far program. Do not judge the ground here.

## one-leaf (a computed chart, not a page picture)

One mahogany leaf in plain sunlight, shown on it and behind it, at three times its brightness so that it can be judged. Left the original's own leaf colour, then what the page made of it before and after commit 193fc09fb. The shape is drawn for the chart alone; the colours are the page's numbers.

Cause: neither wrong wavelengths nor a wrong leaf. A thin sheet was drawn from the mean loss over a band of the eye and not from the mean of its light.

Still short: the leaf is a little yellower and darker than the original (0.064, 0.100, 0.011 beside 0.075, 0.114, 0.023), and passes less green (0.041 beside 0.058).

## What stops larger pictures

Machine: 4 cores, 16 GB, SwiftShader. At 480x300, one new frame comes every one to two minutes once the trees stand. Earlier runs ended when the graphics process passed 10 GB while compiling; see the commits on `cloud/look-woods`.
