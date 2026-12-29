# One lensing system

Reference: lensing-system 01-hole-in-front-of-galaxy, 04-two-holes, 05-cluster-and-dark-cluster, 06-galaxy-ring; not drawn by the engine, the Einstein ring falls short in its older form; missing: galaxies behind a hole, a scene with two holes, a picture of the cluster lens, and the hole before and after the module (equal is expected).

`src/photometric/lens/` and `src/engine/light/lens/shaders/`. Everything is lensed, anything with mass is a lens, the metric is a parameter.

**Face:** `bend.ts`. In: masses, each at a place, by profile (`fields.ts`, `mass.ts`) or metric. `from(d)`: where the light seen in a direction comes from, or null where it falls in. `bend(d)`: the same with magnification. `images(at)`: how a thing behind is seen, each image with its light and its delay. Several masses are passed one after the other.

**One rule:** the cheap map keeps the first term of the bend. Where the first term it leaves out, 15 pi / 4 (GM/c^2 / b)^2, is over `SHARE` (.25) of a pixel, the exact ray is taken: within 172 GM/c^2 for a pixel of 4e-4 radians. Beyond `bentTo` the whole bend is under a pixel.

| File | What |
| --- | --- |
| `paths.ts`, `paths.wgsl` | table of exact rays round a still hole for one eye |
| `table.ts` | the table read on the page's side: one twin of the shaders |
| `sky.wgsl`, `stars.wgsl` | the sky and single stars behind a hole |
| `fields.ts`, `mass.ts`, `planes.ts`, `compact.ts`, `quadrature.ts` | masses in physical units, planes at cosmic distances, scattering and shadow |

**Who uses it now:** the hole's layer, for its rays, its table and the directions it asks the far sky for. Its shader text and tables are the same as before the move.

**Since then** (`port-lensing.md`): spinning and close holes, clusters, falling, flight, warp and other space-times, as the part `bent` of the body trace. What follows is about this older face, which the hole with its disc uses.

**Not yet**
- The finished picture's lens (`engine/light/sky/lens-model.wgsl`, `lensing.ts`) still has its own law and a strength set by hand. After H6 it goes. Then lens scenes get what makes lensing strong in nature: a massive elliptical or a cluster at a real distance, a source far behind it nearly in line, a field of arcseconds to a minute; a slider changes the mass or the distances and says so.
- The second image of a single star behind a hole, inside the ring and mostly fainter: each star has one record, which goes to the image on its own side (`src/engine/light/lens/stars.ts`). The picture on the chip and the time of the bent pass are owed.
- Galaxies behind galaxies, when the march is a service that is asked for tiles: a bent direction enters in `pixel_ray` (`engine/volume/shaders/march/ray.wgsl`) and nowhere else.
- Turning and charged holes have a place in the record and are refused. Masses stand still: one that moves is out by about its speed over that of light.
- Delays only for compact things. A wide mass is a thin sheet: wrong for an eye inside it.
- `images` starts on both sides of each mass; a wide uneven lens may have images that it does not find.
