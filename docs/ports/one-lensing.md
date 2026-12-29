# One lensing system

`src/photometric/lens/` and `src/shaders/photometric/lens/`. Everything is lensed, anything with mass is a lens, the metric is a parameter.

**Face:** `bend.ts`. In: masses, each at a place, by profile (`fields.ts`, `mass.ts`) or metric. `from(d)`: where the light seen in a direction comes from, or null where it falls in. `bend(d)`: the same with magnification. `images(at)`: how a thing behind is seen, each image with its light and its delay. Several masses are passed one after the other.

**One rule:** the cheap map keeps the first term of the bend. Where the first term it leaves out, 15 pi / 4 (GM/c^2 / b)^2, is over `SHARE` (.25) of a pixel, the exact ray is taken: within 172 GM/c^2 for a pixel of 4e-4 radians. Beyond `bentTo` the whole bend is under a pixel.

| File | What |
| --- | --- |
| `paths.ts`, `paths.wgsl` | table of exact rays round a still hole for one eye |
| `table.ts` | the table read on the page's side: one twin of the shaders |
| `sky.wgsl`, `stars.wgsl` | the sky and single stars behind a hole |
| `fields.ts`, `mass.ts`, `planes.ts`, `compact.ts`, `quadrature.ts` | masses in physical units, planes at cosmic distances, scattering and shadow |

**Who uses it now:** the hole's layer, for its rays, its table and the directions it asks the far sky for. Its shader text and tables are the same as before the move.

**Not yet**
- The finished picture's lens (`sky-and-lensing/lens-model.wgsl`, `lensing.ts`) still has its own law and a strength set by hand. After H6 it goes. Then lens scenes get what makes lensing strong in nature: a massive elliptical or a cluster at a real distance, a source far behind it nearly in line, a field of arcseconds to a minute; a slider changes the mass or the distances and says so.
- Single stars, after H1's star step. Galaxies behind galaxies, when the march is a service that is asked for tiles: a bent direction enters in `pixel_ray` (`march/ray.wgsl`) and nowhere else.
- Turning and charged holes have a place in the record and are refused. Masses stand still: one that moves is out by about its speed over that of light.
- Delays only for compact things. A wide mass is a thin sheet: wrong for an eye inside it.
- `images` starts on both sides of each mass; a wide uneven lens may have images that it does not find.

## Lens scenes with real masses (for step 4)

COUNTED with this module's isothermal law and the engine's cosmology. `sigma`: speed of the stars in the lens, km/s, which stands for its mass. These are round, typical values from memory, no fit to a real system.

| Scene | sigma | Redshift, lens and source | Ring | Mass inside it, suns | Field | Source beside the line |
| --- | --- | --- | --- | --- | --- | --- |
| Ring: a massive elliptical | 280 | .2, 1.5 | 1.8" = 6 kpc | 3.6e11 | 18" | .05" |
| Four images: a flattened elliptical | 240 | .3, 1.8 | 1.25" = 6 kpc | 2.4e11 | 12" | .1" |
| Cross: the bulge of a near spiral, a quasar behind | 170 | .04, 1.7 | .8" = .7 kpc | 1.4e10 | 8" | .07" |
| Double ring: two sources | 285 | .22, .6 and 2.4 | 1.4" and 2.0" | 3.0e11 in the first | 20" | .05", .1" |
| Giant arc: a poor cluster | 700 | .35, 2.0 | 10" = 53 kpc | 1.9e13 | 100" | 3" |
| Cluster | 1100, members 100 to 250 | .39, 1.4 to 3.4 | 25" = 134 kpc, a member's 1" | 1.2e14 | 200" | 5 to 15" |
| Merger: two lenses 10 kpc apart | 230 each | .1, 1.0 | 1.3" = 2.5 kpc each | 1e11 each | 16" | .3" |

- An elliptical's ring is about as wide as the galaxy looks, as today's scenes draw it (1.2 to 1.7 disc lengths). So the look stays; the field of view becomes the real one.
- Sharpness: at these fields a pixel of a picture 1890 high is 4 to 100 milliarcseconds. A mirror of 2.4 m resolves some 50, so rings of 1 to 2" are 20 to 40 of its spots across: fine arcs need a larger mirror or the ideal camera.
- Sources: a galaxy at redshift 1 to 2.5 has some 8 kpc to the arcsecond. Bright knots of 1 kpc are .12".
- Sliders: mass (as sigma), the two redshifts, and the source's place. The ring follows and is shown as a number. Ring radius goes as sigma squared, and as 1 less the ratio of the distances: at a fixed mass it cannot be made large by hand.
- An ordinary spiral (150 km/s) has a ring of .6": nothing shows in a wide view, and that is right.
- Names: the present labels name real systems. They become plain ones.
