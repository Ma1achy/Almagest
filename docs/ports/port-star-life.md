# Star life

From `cloud/star-life` (02990a0c6). Astrophage and the Petrova line come from *Project Hail Mary*, the novel by Andy Weir and its film. The laws, the shapes and the pictures are our own.

## The Petrova line

Opens as `petrova-line`, with the filter on. Setting `petrova` turns the filter off and on.

| Part | File | From |
|---|---|---|
| Laws of the cells and of who has them | `src/star-life/old/` | `rules.ts`, `cell.ts`, `num.ts`, `stars.ts`, unchanged but for import paths |
| Strands | `src/star-life/arc.ts`, in a worker | `arc.py`, with NumPy's own numbers; field lines from `threads.h`, `solar.h` |
| The star's field | `src/star-life/kept-star.json` | poles and twists of the star the first pass drew (seed 12) |
| Light of a point for the eye and the hour | `petrova-points.wgsl` | `arc.py`: `strands`, `draw`; `cell.ts`: `lobe` |
| Strands in the picture | `body/threads.wgsl`, `body/curves.wgsl` | `threads.h`; shared with the loops over the Sun |
| Colour, glare, film, glow | `petrova-look.wgsl`, `petrova.ts` | `develop.py`, `clips.py`, and the pink-red look with its halo |

The old flight's frame 148 is the picture the place opens on.

The line is light of 26 µm shown in pink-red; all else in the filter is shown in dim cold blue. The colour, the halo, the wavelength and the width are one record (`PETROVA`).

**The clock.** Lumps of cells travel along the strands with periods of 1.9, .47 and .16 days. The world goes round its star in 224.7 days, and the strands go round with it whole, as if the star's field turned at the world's pace. How many cells fly follows the course of the infection. The place opens at the moment the study shows.

**Colour.** One law near and far, from brightness alone (`LineFilter.hue`), fitted to the approved line.

**Near by** the strands go over into veils (`veil.ts`, `petrova-veil.wgsl`), a cloth for each tuft, between 30 and 90 radii from the stream; among the cells single ones show as sparks (`spark.ts`). Ours, after the owner's references. How bright the sparks are is a choice; how far apart they stand follows from the laws. Places: `petrova-veils`, `petrova-veils-side`, `petrova-veils-inside`, `petrova-sparks`.

**Held by number** (`tests/unit/petrova.test.ts`): places of the strands to 3e-5 of a star's radius, width and density to 1e-4, the eye to 1e-6 radii.

**Differs from the first pass.** Every third of 520 places along a strand is drawn. Wide blurs are mixes of coarser images. Each far star keeps one brightness; in the old film it was dealt anew in every frame. The star's disc in the filter is even, without its spots.

**Not there yet.** The line's shadow in visible light. Strands for stars other than the kept one use the same code but have not been looked at.

## The star and the dark growth over it

Places `astrophage-none`, `astrophage-early`, `astrophage-bloom`, `astrophage-collapse`: the first pass's star at its stages, at the camera of its sheet.

| Part | File | From |
|---|---|---|
| Field of the growth | `src/star-life/mat.ts`, `body/mat-field.wgsl` | `mat.h` |
| Maps, one for each 1.3 days | `src/photometric/body/mat.ts`, `body/mat-bake.wgsl` | `clips.py` blended keys 2.8 days apart |
| Cut for the record's cover | counts on the card, search on the processor | `infected.py`, `Mat` |
| Two decks over the star | `body/mat.wgsl` | `life.cpp`, `mat_view` |
| Close by: a fine square of the field, a marched layer over it | `src/photometric/body/mat-near.ts`, `body/mat-near-bake.wgsl`, `body/mat-near.wgsl` | `near.h`; `life.cpp`, `mat_patch`, `mat_near` |

The cover follows the course of the infection (`old/rules.ts`) with the clock, and the growth breaks into holes as it falls. All that the star lights gets the dimmed light.

**Held by number** (`tests/unit/star-life-mat.test.ts`): the field to .001 on average; the cut; the cover between keys to half a per cent.

Place `astrophage-near` stands where the old close view stood. Below .9 radii of height the close view takes over, whole from .5. It uses the last texture the trace has, so beside a corona, a hole or bent light the far view stands alone.

**Differs.** The film's curve is fitted (.3 of 255) and its glare left out.
