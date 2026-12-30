# drawn-host

## What works and how to ask

- Open the page with `?drawn=ink`, `?drawn=chalk`, `?drawn=watercolour` or `?drawn=oil`. The other modes of `drawn/marks/paper.ts` are taken too: they use the pen, chalk or wash law with their own paper.
- The look is a pass over the finished picture. It reads the picture (light) and the depth buffer. Normals are worked out from depth in the shader.
- Marks stand on a nested lattice in the coordinates of the frame, seeded by the frame's address (`drawn/looks/law.wgsl`). Coming nearer adds marks and moves none.
- A look is a record (`drawn/looks/records.ts`): paper (`MODES`), ink (spacing, alpha, colour, knee, edges), hatch (ways, mark length and width), washes, dry media. Tone and hatching use the old `coverOf`, `dotted`, `areaFor` and `share`.
- Off: no pass is loaded, no texture is made and the frame draws straight to the canvas. The depth texture can now always be read, and a small idle host is registered.

Chain from page to host:

1. `src/app/destination.ts` reads `?drawn=`.
2. `src/session/workers/address.ts` `Destination.drawn` carries it.
3. `src/session/index.ts` puts it in `obs.drawn`.
4. `src/engine/render/frame/render.gpu.ts` hands `obs.drawn.mode` to the flat host.
5. `src/engine/render/debug-picture/pass.gpu.ts` puts it on the frame, draws the picture behind the look and calls it.
6. `src/session/plug/pictures.ts` registers the host (the one line).
7. `src/engine/render/frame/guests.ts` opens it last, through `Hosts` in `hosts.ts`.
8. `src/engine/render/frame/drawn-host.ts` loads the pass when first asked.
9. `src/engine/render/drawn/looks/pass.gpu.ts` draws it, from `pass.wgsl`.

## Checked

- `tests/unit/engine/render/drawn/looks.test.ts` runs the shader's own law on the processor over a made picture (ground, tree, stars). Under a turn and a step, ink finds 2699 of 2704 marks again and chalk 1097 of 1100, all within 0.41 px. A mark not found again is checked not to have moved. On the tree's crown, marks go 306, 938, 1982 as its pixels go 3244, 7984, 18460.
- That test follows the shader's loop over cells in TypeScript. Its normals are the true ones, not those from depth, and it does not cover the stars, edges or wash.
- The real pass ran on the software graphics device (SwiftShader) over the same made picture in all four looks with no errors. The pictures were looked at but are not kept in the repository.
- `validate:wgsl` passes, `promises` is clean, `help` answers.
- Not run: the page itself with a look on, and any real graphics chip. So the edits to the frame have been type-checked only.

## Failing

- `npm run rules`: one new breach over the starting branch's 27. `frame/drawn-host.ts` loads `drawn/looks/pass.gpu.ts`, and the rule bars the page from loading anything under `drawn/`, even on demand. It was not added to the list. The same entry now also shows in the already failing `tests/unit/app/imports.test.ts`.
- Failing before this work and unchanged: 6 tests (app imports, modules, settled views, `drawn/lines/index`), `drawn/ink.test.ts` not loading, and 3 type errors (`app/main.ts`, two tests).

## What is left

- The host is not told which thing stands at each pixel, and no motion. Marks are anchored to the eye's frame, so they are dealt again when the frame changes, and they slide on anything that moves within its frame.
- Stars are found as bright points of the sky in the picture, not seeded by star address.
- The old drawings of galaxies, sheets and hand-drawn marks in `drawn/` are still asked by nothing on the page. The new looks use none of the owner's marks or hands.
- Pen ink follows the old convention that light is inked, so a bright sky would come out black. Pen tones above about 0.6 look alike.
- The cost is not measured. Each pixel asks 27 cells for each hatching way, over 5 levels. A pass over the 640 by 428 made picture took about 1.5 s in software.
- Far from a frame's origin, or with a very wide range of depth, the lattice has not been tried.

## Needs

- A decision on the rule: allow this one on-demand load, or move the looks out of `drawn/`.
- A thing number for each pixel, and a table of each thing's address, place and axes, from the passes that draw them. The law already takes a thing's own coordinates.
- A control on the page or a verb to choose a look. Only the address line does it now, and it is not saved with a view.

## Look at

- Files changed outside the two named: `hosts.ts`, `guests.ts`, `render.gpu.ts`, `pass.gpu.ts`, `passes.gpu.ts`, `session/index.ts`, `session/workers/address.ts`, `app/destination.ts`. A pass over the finished picture needed the frame to draw behind it.
- New folder `drawn/looks/` (nobody to ask).
- `marks/hatch.ts` now exports `FULL`.
- How ink, chalk, watercolour and oil look on a real chip.

## Gone

- The one reference in `drawn/` to `generateProceduralSplats` (a type in `marks/paths.ts`). No other code there was found that served only splats. `generateProceduralSplats` is still called elsewhere, outside this job.
