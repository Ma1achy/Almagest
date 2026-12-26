# Crafted gas in star-forming regions

Most walls of an H II region come from the scene's own turbulent dust (`makers/galaxy/physics/nebular/front.ts`). About 60% of the
regions younger than 6 Myr also get a few hand-placed pieces. The natural front map is built first and is not changed.

| Part | CPU | Shader |
| --- | --- | --- |
| Pieces: pillars, tall towers, hooks, arches, globules, tailed globules, lanes | `makers/galaxy/physics/nebular/crafted.ts` | `kinds/nebula/shaders/crafted-gas.wgsl` |
| Second pair of distances (shadow start and end) | `makers/galaxy/physics/nebular/crafted-front.ts` | `kinds/nebula/shaders/crafted-build.wgsl` |
| Teardrop discs, two-sided jets, wind bubbles | `makers/galaxy/physics/nebular/young.ts` | `kinds/nebula/shaders/crafted-march.wgsl` |
| Choice, packing, atlas block | `kinds/nebula/crafted-gpu.ts` | rows at the end of `vt_tables` |

Hooks: `hii-march.wgsl` calls `crf_begin`, `crf_limit`, `crf_step`, `crf_bodies` and reads row 6 of a region;
`hii-gpu.ts` runs the extra passes; `hii-build.wgsl` and `front.ts` are untouched.

## How it is lit

A piece is only dense gas. Along each direction the front eats into it at `cII sqrt(nII / n)` for 0.05 Myr [A]; where it
stops is `a`, and where the dense gas ends is `b`. The photons the cavity has not used by `a` are all used in a skin 0.12
of the piece's radius thick. Between `a` and `b` nothing is lit and the gas stays. Behind `b` light comes back, sooner
behind small pieces, because the cluster is about 1 pc across. Nothing paints a rim.

## Books

- Gas: a region's pieces take at most 35% of what its front has swept up, and the walls hold that much less.
- Light: photons that come back behind a piece, and those that teardrops and bubbles catch, are taken off the whole region.
- Jets shine by their own shocks. They are set at the bright end of known jets, about 0.1 Lsun in Ha [A]; ordinary ones
  are lost in a nebula's glow.

## Cost

- Atlas: one more rgba16float layer, 2048 x 1960 x 8 bytes = 32 MB (64 to 96 MB). It is allocated whatever the scene.
- Tables: 505 rows (8 kB) for each of the 52 atlas cells of 128 and up, 0.4 MB in all.
- A ray through a region without pieces: one table read a step. With pieces: up to 24 ball tests and up to 48 body tests
  when it enters a span; then one more map read a step (two between levels), and near a piece two gas evaluations a
  step, each of two turbulence reads and that piece's capsules (2 to 22). A small body it meets costs 32 samples, once.
- Choosing the pieces of a region runs once on the main thread, one region a frame.

## Tools

`tools/nebular/craft`: `node run.mjs sheet.ts OUT` draws pairs on the CPU, `tone.py` makes the sheets, `parity.mjs` checks
the shaders against the CPU in a browser, `frame.mjs` draws the same region with the real renderer.

## Shear: why real frames show empty nebulae today

Seen on the base commit (51401fd1), before any of this: `birthplace.ts` and `hiiScene` read the dust field with its default
shear, while the shader bends the field by the galaxy's own table (`dust_shear`). The two fields agree nowhere. At 20 unpicked
clusters the CPU read 0.1 to 26 times the mean gas (mostly above 2), and the drawn field mostly below 0.3. Young clusters are
born in clumps that are not drawn, their fronts run out into thin gas, and little glows.

`birth-shear.patch` (apply from the repository root) makes both use `makers/galaxy/physics/dust/scene-shear.ts`. It moves every young
cluster, so it is left for the owner to decide. With it a software-rendered frame of one region shows the bright walls the
CPU picture has. Crafted pieces are placed by the drawn field either way. The CPU sheets use the default shear for both
the births and the gas, so they show what the renderer would with the patch, not what it shows now.
