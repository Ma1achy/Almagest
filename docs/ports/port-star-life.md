# Star life

From `cloud/star-life` (02990a0c6). Astrophage and the Petrova line come from Andy Weir's novel *Project Hail Mary*. The laws, the shapes and the pictures are our own.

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

**The clock.** Lumps of cells travel along the strands with periods of 1.9, .47 and .16 days. The world goes round its star in 224.7 days, and the strands go round with it whole, as if the star's field turned at the world's pace. The place opens at the moment the study shows.

**Held by number** (`tests/unit/petrova.test.ts`): places of the strands to 3e-5 of a star's radius, width and density to 1e-4, the eye to 1e-6 radii.

**Differs from the first pass.** Every third of 520 places along a strand is drawn. Wide blurs are mixes of coarser images. Each far star keeps one brightness; in the old film it was dealt anew in every frame. The star's disc in the filter is even, without its spots.

**Not there yet.** The line's shadow in visible light. Strands for stars other than the kept one use the same code but have not been looked at.
