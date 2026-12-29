# The old ground close by, in the engine

The maker of `cloud/ground-close` (its document: `photoreal/docs/objects/ground-close.md` on that branch) stands whole in `src/makers/ground/core`: rocks, their paint, how they come to rest, soil, ripples, cracks, bowls, and all its places. One line was added to one of its files (`stone.rs`: a browser has no disk). `lay.rs` and `door.rs` are new: they ask for a box of ground or of pieces instead of what one camera sees, with the steps and numbers of `scenes::make`.

## How it is drawn

- A land may hold one place made by hand: `place: { maker, at, heading }` (`kinds/planet/land/placed.ts`). Its broad height goes into the relief, so camera, horizon and other things stand on it; its full ground goes into the pages. The ray, the sun's shadow and the levels are those of all other ground.
- Such pages hold the maker's three colours (610, 550, 465 nm) in place of shares of soils. `lands.paint` gives them to the bands in use; beyond them the outer colour is held on. This is the first step only: **the colours are to give way to the soils' rows, in steps that keep the picture.**
- Pieces from 3 cm to 4 m are the kind `ground-pieces`. From afar their bodies are the maker's solids met along the ways of a ball, near by its own meshes, with its paint at each corner; dust on level faces is laid by the shader, since it hangs on how a piece lies. Finer pieces, and far ones, are bumps in the pages, as the maker draws them.
- Loose stones keep off the place.

## All over a world

Every dry ball of rock that one can land on has this ground by itself (`land.strewn`, `kinds/planet/land/strewn.ts`): from its air alone it follows whether Mars's maker lays it or the Moon's (`engine/body/system.ts`). The world keeps its own hills, craters and heights; the maker's ground, flat and without end, lies on them. For that the maker has a switch (`WIDE` in `places2.rs`): no hills of its own, slabs also farther than 55 m from its first eye. A world is cut into blocks two kilometres wide, each with a piece of its own from a square of 16 km, turned its own way; two blocks go over into each other within 24 m. Heights come in under texels of 60 m, colours from 30 m to 6 m. The stones are the kind `ground-pieces`, which switches itself on (`Kind.wanted`).

## Stones near by

The three near levels are the maker's own meshes with a quarter, half and all of the cells that its pictures had (170, 100, 60 and 34 along a body, by size). Bodies over 25 cm have a mesh each, made when it is needed.

## What differs from the old picture, known without having seen one

- Light: the engine's sun, air and shadow, not the maker's sky, bounces and light inside ice. Airless soil has the ground's one law, not the maker's (Hapke), so the Moon will lack its bright spot opposite the sun.
- From afar a body is a length in each direction from its middle: pits and overhangs are filled there.
- Every piece comes with a rough body of 80 flat faces. The finer ones (up to half a minute for a size) are made once in a worker and kept in the browser between visits.
- Glints are not drawn.

All places of the maker have a number in `door.rs`, but for the forest floor and the ladder of one spot, which read a file, and near views of a place that is there. Bodies put down by hand (basalt columns, tors, honeycombed sandstone, the row of kinds) are patches of one with their own number of cells; open water is that of a living planet's pages.
