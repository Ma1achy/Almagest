# port-systems

Star systems from a seed: record, clock positions, bodies by size, orbits as data, edits in the link.

In work.

## From the join (24 December 2026)

Joined at 4f6580d5d6: records from a seed, orbits by the clock, a star of the galaxy opened as a system, values to change, rings. To mend on the port's branch, most important first:

1. Rings change the body trace by replacing pieces of its text (`withRings`). The guard refuses when a piece is not there once, so it cannot fail silently, but every edit of the trace can break it. Give the trace fixed places for optional parts (`// #flow` and `flow-wgsl.ts` do this in the galaxy march) and hang the rings there.
2. The tables of reflected light (`REFLECT` in `body/system.ts`) are the port's own. They move into the shared material rows when the spine brings them (`src/engine`); until then add no second list of them elsewhere.
3. A star clicked in the sky comes before a galaxy behind it. When the eye enters another galaxy the star system is closed (`universe.ts`, `arrive`), as its place is in the old galaxy's units.
4. `update()` builds a JSON key a frame. Compare numbers instead; it runs in every moving picture.
