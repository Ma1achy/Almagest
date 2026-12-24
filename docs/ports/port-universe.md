# port-universe: the sky is the catalogue

Started 24 December 2026 from `foundation-next`. Work in progress.

Aim: every background galaxy of the engine is a record of the seeded catalogue (`src/universe`), drawn by size on screen, can be picked, linked to and flown to, and becomes a full galaxy in the one march.

## From the join (24 December 2026)

Joined at 74f8ecfb89: the catalogue as the sky, hand-over, flights, picking, the census galaxy with the mass and light of its own record. Off by default. To mend on the port's branch, most important first:

1. The depth of a sky at rest hangs on the speed of the machine: `PATIENCE` ends the deepening after a question of more than 60 s. The same place must show the same sky everywhere. Bound it by the work asked (tiles, or galaxies listed), not by seconds; a slow machine only takes longer.
2. `arrive()` goes on after 8 s even when the next galaxy is not made. Scenes are now always made in the worker (up to a minute), and the page never makes one itself. Wait for `sceneState` and let the sky draw both, without a clock.
3. The first sky takes about a minute. Say what the time goes into, and ship or build first what the start place needs, so that the sky can be on by default. Tell the wait through `tellProgress` (`src/progress.ts`), as the other loads do.
4. `THIN` hides the painted web by a very small density and scales the means back. Give the sky's shader a word that says which sky it is instead.
5. `sceneState` reads the renderer's cache keys. When the hot files are split it becomes an answer of the scene builder; keep its callers to the two there are.
