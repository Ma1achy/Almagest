# Giants and rings: original left, new right

Files that end in `-native` show the new giant and ring parts alone, run by this machine's processor through the engine's own compose shader. They have no stars, no lens, no film of the page, and are **not** pictures of the page. Their brightness is set to the original's. Pictures of the page itself have the plain name.

| Pair | What is still worse |
|---|---|
| saturn-lit | **the page itself**, 480x300, held after six minutes, not settled: only the first pass of 16 px blocks, so nothing about sharpness can be judged. Place, colours, rings and the ball's shadow are right |
| saturn-lit-native | no stars or moons; the shaded side is a little redder |
| saturn-unlit-native | no moons |
| saturn-edge-native | no moon and no shadow of a moon on the ball |
| saturn-backlit-native | the bright rim of the rings is ragged, one ray a pixel; ringshine is redder than the original's |
| saturn-crescent-native | no glare of the lens round the crescent |
| saturn-pole-native | nothing found beyond the missing stars |
| saturn-bands-native | nothing found beyond the exposure |
| saturn-full-native | drawn with the later rings (ringed-giants), so it differs from this older original by intent |
| saturn-hexagon-native | the day's edge lies elsewhere: ours is where the star's height puts it; the hexagon is sharper than the original's |
| rings-close-native | faint spokes show that the original picture has not |
| rings-close-unlit-native | the dense middle ring is redder; the original is olive brown there |
| uranus-native, uranus-close-native | no moons |
| neptune-native, neptune-close-native | a little bluer than the original; no shadow of a moon |
| young-native, young-close-native | no moon |
| great-spot-native | softer in the lower right, where the storm piece ends and the map of the whole planet takes over |
| festoons-native | relief of the smallest clouds a little weaker |
| jupiter-south-pole-native | the day's edge lies elsewhere, as for the hexagon; the shaded half is darker and its relief weaker |
| jupiter-full-native | no moon and no shadow of one |
| jupiter-crescent-native | nothing found beyond the exposure |

Not made yet: clouds with depth when the eye goes down into the tops (giant-descent), and rings seen as single boulders (rings-ice-2).

## Why pages with rings crashed ("Target crashed")

SwiftShader copies every function into each place that calls it. The rings' relief called its height law from seven places inside loops, and building that one program took more than 9 GB. With one place it takes 0.6 GB, with the same numbers. Mended in e419c59fe on cloud/look-giants. A page without rings that crashes has another cause: watch the memory of the browser's gpu process and build each part alone.

## Why there is no finished picture of the page

On this processor the page did not finish its first round of rays (six minutes at 480x300, still in 16 px blocks). A batch of few rays marches about 2.4 million samples through the galaxy that the eye sits in, and the page sends only what a graphics chip does in some milliseconds. That is the shared march and its pacing (src/engine/render/picture), left as it is. To be looked at on a real chip.
