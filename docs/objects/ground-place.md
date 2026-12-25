# The old ground close by, in the engine

The maker of `cloud/ground-close` (its document: `photoreal/docs/objects/ground-close.md` on that branch) stands whole in `src/ground/core`: rocks, their paint, how they come to rest, soil, ripples, cracks, bowls, and all its places. One line was added to one of its files (`stone.rs`: a browser has no disk). `lay.rs` and `door.rs` are new: they ask for a box of ground or of pieces instead of what one camera sees, with the steps and numbers of `scenes::make`.

## How it is drawn

- A land may hold one place made by hand: `place: { maker, at, heading }` (`body/land/placed.ts`). Its broad height goes into the relief, so camera, horizon and other things stand on it; its full ground goes into the pages. The ray, the sun's shadow and the levels are those of all other ground.
- Such pages hold the maker's three colours (610, 550, 465 nm) in place of shares of soils. `lands.paint` gives them to the bands in use; beyond them the outer colour is held on. This is the first step only: **the colours are to give way to the soils' rows, in steps that keep the picture.**
- Pieces from 3 cm to 4 m are the kind `ground-pieces`. Their bodies are the maker's solids met along the ways of a ball, with its paint at each corner; dust on level faces is laid by the shader, since it hangs on how a piece lies. Finer pieces, and far ones, are bumps in the pages, as the maker draws them.
- Loose stones keep off the place.

## What differs from the old picture, known without having seen one

- Light: the engine's sun, air and shadow, not the maker's sky, bounces and light inside ice. Airless soil has the ground's one law, not the maker's (Hapke), so the Moon will lack its bright spot opposite the sun.
- A body is a length in each direction from its middle: deep pits and overhangs are filled.
- Bodies and paint are as fine as 24 triangles along an edge of the ball. A stone that fills the picture will look soft.
- Every piece comes with a rough body of 80 flat faces. The finer ones (up to half a minute for a size) are made once in a worker and kept in the browser between visits.
- Glints are not drawn.

Only `mars` and `moon` have a number in `door.rs`. The other places need water, plants, or blocks set by hand.
