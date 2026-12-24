# photometric

Scenes, physics and the renderer. [`docs/engine.md`](../../docs/engine.md) follows a frame through it.

| Folder | Holds |
| --- | --- |
| `scene` | where galaxies, their parts and their stars stand; frames and units |
| `physics` | gas, dust, stars, dark matter, nebulae, planets, lensing: laws and measured tables, no drawing |
| `subsystems` | the emitters that turn a galaxy into stars, clusters, dust and nebulae |
| `sim` | mergers |
| `volume` | the octree that gas, dust and unresolved light are marched through, and what fills it |
| `gpu` | device, passes, pipelines, memory, errors and recovery, telescope passes, display |
| `observe` | exposure, point spread, detector, sky background, tone |
| `film` | film cameras, stocks, halation, development |
| `drawn` | ink, chalk, oil, watercolour, pencil |
| `body` | star systems: suns, planets, ground, thin air |
| `planet` | thick air, clouds, sea and height pages; used by tools, not yet by the engine |
| `census` | a population of galaxies from haloes and their histories |
| `generated` | tables made by tools, with their hashes in `integrity.json`; `config.ts`, the engine's settings, is edited by hand |

Files at the top:

- `renderer.ts` owns the passes of a frame, `renderer-owner.ts` the device they run on.
- `presets.ts`, `real-galaxies.ts`, `milky-way.ts`, `from-votes-photometric.ts`, `surprise.ts`: the scenes. Where their numbers come from: [`docs/provenance.md`](../../docs/provenance.md).
- `procedural.ts`, `catalogue-worker.ts`: from parameters to records.
- `dust-volume.ts`, `stellar-volume.ts`, `lensing.ts`: the march, the starlight grids, lensing.
- `camera-optics.ts`, `spectra.ts`, `stpsf.ts`: instruments and bands.
- `export.ts`: saved pictures and links.
