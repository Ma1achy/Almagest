# port-far-sky: the galaxy round the camera, kept by direction

24 December 2026, from `foundation-next` 2952a7db2. COUNTED: from the code or a unit test. **Not drawn on a graphics chip yet; no picture, no time and no error has been measured.**

**In one paragraph.** Near a star, a planet or a hole, everything the dust march would show is far away and hardly shifts. With one switch it is kept as tiles on the faces of a cube round the camera, as light and dust in four depth layers, and read instead of marched. The tiles are filled by the march the closure pages already use, so there is no second march and no new law. Stars stay points. The planes that come out are the ones the march writes, so nothing after them changes.

## Where it is on (25 December)

By itself where the eye is within some 700 AU of a star system's middle (engine/body/pass.ts `within`), there one tile a frame once a view has been whole; elsewhere by the switch. A fine tile that comes in place of a coarser one passes over from it in 16 frames. By day under thick air nothing of the galaxy is marched (engine/body/day-sky.ts). Not drawn on a chip in this form.

## Switch

`obs.farSky`, in the interface *Sky, Keep the far sky*; off by default. Off, no buffer, texture or pipeline of it is made and the march runs as before.

## How it works

| Piece | Where |
|---|---|
| Faces, tiles in view, what to renew, the store | `src/engine/volume/far-sky.ts` |
| The one layout and the one reader by direction (`fs_read`) | `src/engine/volume/shaders/far-sky.wgsl` |
| Reader for the dust planes | `src/engine/volume/shaders/far-sky-read.wgsl` |
| Light and dust from one direction, for bent rays and mirrors (`far_light`) | `src/engine/volume/shaders/far-sky-light.wgsl` |
| March of a tile | `cl_build` of `dust-closure-march.wgsl`, unchanged |

1. **Tile:** 64 x 64 texels with a border of 2, for one level of detail, with the eye it was made for. Its texels are a page's: light, column and distance for each of four layers.
2. **Layers** join at spheres round the tile's eye, at .02, .2 and 1.2 scene units (about 90 pc, 900 pc and 5.6 kpc in the Milky Way). The first begins at the eye.
3. **Level** follows the focal length: a texel is at most a sixth wider than one of the march. If the view would need more than two thirds of the store, it is one level coarser, and stays so for that lens: how many tiles are in view hangs on where the cube's edges lie, and a level that changed back and forth in a turn threw all tiles away 24 times a round.
4. **Renewal,** 4 tiles a frame: missing in view first, then a floor of 24 coarse tiles over all directions, then the most shifted, then a ring round the view. A tile is due when something 2.8e-4 units away (1.3 pc) has shifted by half a texel, or when the octree has gained detail since.
5. **No flash:** a tile is marched whole into a scratch texture and copied to its slot afterwards. Until every tile in view is there the frame is marched as without the store. After a jump, a cut to another direction, or for other bands or another scene, the same. In a turn a tile that is not there yet is read from one four times coarser a side, kept a ring ahead; the view is never marched whole for it.
6. **Reading:** the tile the ray points at gives the distance of the content; its direction from that tile's eye is then looked up. So tiles with different eyes meet at the right place.

## Reading by direction

`far_light(d)` gives the light of one ray in nMgy a steradian, the share let through for what lies behind, and whether there is anything to read. It knows no law of bending or reflection: whoever calls it has the direction already, in the scene's axes. `FarSky.reader()` gives the five bindings, always in the same order. `FarSky.ask(who, directions, radians)` has tiles made outside the view, at most 64, within the same 4 a frame; until they are there the coarse floor answers. Single stars are not in it.

The rays bent by a hole, and with them the one lensing law, belong to `port-stars-holes` (agreed 24 December). **Nothing calls `far_light` yet.** A capture marches its own view, but bent rays in it would read the store as the last live frame left it.

Kept depth shells (`exp/recon`) can join: same texel, same reader, other radii, and tiles that last less long. That is not built.

## Bound

One setting: `FAR_SKY.tiles` in `far-sky.ts`. COUNTED, for any picture size:

| | |
|---|---|
| Rays marched a frame, at most | 74 000 (4 tiles, 4 rays a texel); at rest 0 |
| Store | 85 MB, 384 tiles; scratch for tiles under 1 MB |
| Reader at 3024 x 1890 | 1.43 million rays, 4 layers, 17 texels each, at most 3 searches of 32 entries |

Every tile's march is cut to the submit budget by rows, as a page's. No loop is without a bound.

How far one can go before a renewal: half a texel at 1.3 pc is about 260 au in the Milky Way, for a face 1024 texels wide (a view 40 degrees high and 860 pixels; COUNTED from the rule, not seen).

## Hooks in shared files

| File | Hook |
|---|---|
| `engine/volume/dust-volume.ts` | `fromSky()`, called by one line in `encode()`; `usesSky()` is the one condition; `dropSky()` where pages are dropped; one term in `accumulating` |
| `engine/volume/closure.ts` | three constants exported |
| `engine/renderer.ts` | shader texts; the switch handed on |
| `makers/galaxy/types.ts`, `export.ts`, `engine/camera/graph/observe.ts`, `ui/schema.ts` | the setting |
| `tools/gpu-safe/hook.mjs`, `docs/gpu-work.json` | the new march site |

## Missing

1. **Pictures, error against the full march, march steps with and without.** The bench gives them: `--set '{"farSky":true}'`, scenes `inside` and `planet`.
2. **Callers of `far_light`:** the hole's bent rays, then water.
3. **Nearer than the first layer** nothing is marched live: all of a ray is kept. Fast flight inside the disc therefore marches as before.
4. **Captures** march, as they do with pages.
5. **Galaxies with gas carried off a disc** (`port-galaxies`) and stored flows are left to the march, because `cl_build` is made without them. `usesSky()` asks for `vt.carries`, which exists once that port has joined.
6. An opaque body does not spare the tiles behind it.
7. Extra filters (supplementary layers) march.
