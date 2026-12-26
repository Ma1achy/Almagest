# port-universe: the sky is the catalogue

Reference: Hubble_press-after (deep field), galaxy-census-2 showcase and before_after; the painted deep field holds, the catalogue's own sky is not drawn by the engine; missing: a picture of the catalogue's sky and a flight between two galaxies as a clip.

24 December 2026, from `foundation-next` 2d5abcd6. Pictures: branch `cloud/port-universe-images`. MEASURED: by the scripts named, on a 4-core server without a graphics card. COUNTED: from the lists or the code. **No frame rate was measured.**

**In one paragraph.** With one switch the galaxies behind the scene are those of the seeded catalogue (`src/universe`), at their real places, and can be picked, linked and flown to. They go into the buffers of the painted deep field in its own format, so **no shader changed**. Near enough, the largest one becomes the scene: a full galaxy in the one march, made from its own record. The one left behind folds back into a row of the sky. One galaxy is full at a time.

## Switch

`obs.universeSky`, in the interface *Sky, Real places*; off by default. It needs *Background galaxies* on. `obs.universeAt` holds the address of the galaxy the scene is, so a link opens there.

Off, the code of the universe is not even loaded (it is imported at first use), and the renderer takes its old branch.

## How it works

| Piece | Where |
|---|---|
| Entries of the catalogue to rows of the sky; colours; tiles' lists; picking; glow of the unlisted; first light | `src/universe/sky.ts` |
| Where the scene stands, questions to the catalogue, hand-over, flights, links | `src/session/universe.ts` |
| Tiles kept in the browser between visits (IndexedDB, under the build's name) | `src/engine/shelf.ts` |

1. **Size on screen decides.** Under a pixel a galaxy is one row: a point with all its light. Above, two rows: spheroid and disc, each with its own colour, size and tilt, the disc with the painted field's faint arms. Above `FULL_PX` (14 pixels of half-light radius on a picture 1000 high) it is made in full.
2. **Colour** comes from the record's eight bands after dust, shifted, dimmed by 1 / (distance² (1 + z)) and by the hydrogen on the way. Past 2 µm: dust as a grey body, then the radio law; X-rays from the record. The band's middle wavelength is used, not the filter's curve.
3. **Hand-over.** The next galaxy's catalogue is made in the background while the old scene is still drawn. Then the frame changes under a resting eye: place, axes, unit and speed are written anew in the new galaxy's frame, and until its volumes are built both galaxies are rows and **no ray is marched**. Then it is shown and its row is taken out in the same frame. This follows `volumes.md`: swap, do not fade.
4. **Between galaxies** nothing of the scene is drawn. A free flight goes faster there, by the distance to the nearest listed galaxy.
5. **Scenes that are no record** (presets, mergers, the Milky Way) stand in for the record at their address, by default the larger spiral of the scene `group`. They fold back into a row made from their parameters and come back unchanged.
6. **Glow.** Galaxies too faint to be listed are one even light: `mean` of the catalogue summed along the sight line. MEASURED: 4.8 nW m⁻² sr⁻¹ at 0.62 µm (`universe-glow.test.ts`).
7. **First light** is a black body of 2.7255 K times (1 + z of the eye), added to that glow. A place for `cloud/cmb` and `cloud/early-universe`: `firstLight()` in `sky.ts`. No ripples.

## Picking, names and links

A click tells what is there, a double click flies to it. `Universe.pick`, `targets`, `record` and `flyTo` take and give `{ galaxy: Address }`, the shape `Where` of `cloud/names-and-search`, so its finder can be joined without a change. Discs turn by the rule of its `axesOf`, sign for sign. That rule takes the record's `turn` (0 to 1) as radians, so discs turn by at most one radian: a fault of both, to be mended in both at once. Names are not shown yet, because that branch is not in the foundation.

## Mass and light agree

`params.ages` was carried and not read, so the engine worked the mass back from the light with its own mixture of stars. MEASURED on 12 records of the home group: 1.2 to 3 times too heavy, and the gas with it. Now `stellarBudget` (`makers/galaxy/physics/galaxy-model.ts`) takes mass, spheroid light and the light of stars under a billion years from the record. All eight test galaxies weigh what their records say (`census-mass.test.ts`). Presets carry no ages and stay as they were. A side effect: the dusty early galaxy of `eight.json`, which crashed the emitter before, is made.

## Hooks in shared files

| File | Hook |
|---|---|
| `engine/renderer.ts` | Sky lists and mean from `owner.universe` when set; no painted neighbours then; no rays and no points while `empty`; `sceneState`, `canPrepare` |
| `engine/renderer-owner.ts`, `engine/gpu/context.ts` | `universe` beside `bodies`; it outlives the device |
| `makers/galaxy/physics/galaxy-model.ts` | The record's mass and shares |
| `makers/galaxy/types.ts`, `export.ts`, `engine/camera/graph/observe.ts`, `ui/schema.ts` | The two settings, their stage and their line |
| `session/renderer-session.ts` | Follows the switch each frame, pace of free flight, preset changes |
| `ui/engine.ts`, `ui/digicam.ts` | Double click, words for a click |
| `headless.ts` | `universe()` for tools |
| `universe/catalogue.ts`, `pool.ts` | Narrow cones get no more spare room than their own width; `size`, `save`, `load` |

## Cost

Bound by one setting: `MOST_GALAXIES` = 2048 in `sky.ts`. COUNTED at 3024 x 1890 with `tools/universe/sky-counts.ts`; the full list is made of the brightest home galaxies repeated, so it is nearer the worst case than the usual one.

@@COUNTS@@

Passes: none new. Memory on the card: none new (the painted field's 16 MB buffer). While the eye is between galaxies the march and the points are not run.

## Errors

A question that fails leaves the sky as it was, with the reason in `Universe.trouble`; a catalogue that cannot be opened leaves the painted sky. Lists that would not fit the buffer are halved until they do. Everything lives in ordinary memory, so after a lost device the next frame writes it again. Nothing here compiles a shader.

@@SEEN@@

## Not good enough yet

1. **The first sky is slow.** Making the web takes 0.25 to 0.4 s a tile, and that is the catalogue's own cost. MEASURED: a field 46 degrees wide to magnitude 12 took 69 s in one thread; a field 2.3 degrees wide showed 4 galaxies to magnitude 15 after 76 s. A telescope's field of a few minutes of arc therefore stays almost empty for a long time, where the painted field shows hundreds. This is why the switch is off by default. Tiles are kept for the next visit, which helps only then. (IndexedDB was not tried in a browser: only builds use it, and the pictures here come from the development server.)
2. **One full galaxy, not a few.** A second near one stays a smooth row, however large. `placements` can hold up to four, but all share one set of parameters today.
3. A row lies behind the scene's dust even when its galaxy is nearer than the scene's.
4. A preset's row takes its light before dust, so it is a little too bright and blue against the full one.
5. Spheroids' share of each band comes from two average spectra, not from the record.
6. Light has the catalogue's own faults: too few bright spirals, 0.6 of the measured counts at magnitude 17.8 (`universe-catalogue.md`).
7. The glow is even over the sky; `density` of the catalogue is not used.

## Next

1. Tiles for home shipped with the page, and noise made in blocks of eight.
2. `placements` with parameters and axes of their own, then two or three full galaxies.
3. Join `names-and-search`; ripples from `cloud/cmb`.
4. Rows in front of the scene through `local_group`, which already stands before the dust.

## From the join (24 December 2026)

Joined at 74f8ecfb89: the catalogue as the sky, hand-over, flights, picking, the census galaxy with the mass and light of its own record. Off by default. To mend on the port's branch, most important first:

1. The depth of a sky at rest hangs on the speed of the machine: `PATIENCE` ends the deepening after a question of more than 60 s. The same place must show the same sky everywhere. Bound it by the work asked (tiles, or galaxies listed), not by seconds; a slow machine only takes longer.
2. `arrive()` goes on after 8 s even when the next galaxy is not made. Scenes are now always made in the worker (up to a minute), and the page never makes one itself. Wait for `sceneState` and let the sky draw both, without a clock.
3. The first sky takes about a minute. Say what the time goes into, and ship or build first what the start place needs, so that the sky can be on by default. Tell the wait through `tellProgress` (`src/app/progress.ts`), as the other loads do.
4. `THIN` hides the painted web by a very small density and scales the means back. Give the sky's shader a word that says which sky it is instead.
5. `sceneState` reads the renderer's cache keys. When the hot files are split it becomes an answer of the scene builder; keep its callers to the two there are.
6. `@@COUNTS@@` and `@@SEEN@@` in this document still wait for their tables.
7. One record's `turn` read as radians here and in `cloud/names-and-search`: mend it in both in one commit, before links to stars exist.
