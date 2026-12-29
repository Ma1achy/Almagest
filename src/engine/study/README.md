# Studied nebulae

Objects that were made and judged one by one on branches of their own, drawn by the engine's one march. A scene holds at most one (`params.study`); `scenes.ts` lists them with the light of their old pictures, `src/ui/engine.ts` opens them.

| File | What |
|---|---|
| `index.ts` | every study by name, and the shader of each kind |
| `types.ts` | what a study is: lights with their places in the spectrum, its own numbers, how the old picture looks at it |
| `rows.ts`, `uniform.ts` | the one uniform buffer: axes, colours of each light in each band table, own numbers |
| `study-gpu.ts` | its prim in the tree, its maps, its buffer; stands in the bindings of the stored flows, which such a scene does not have |
| `study-wgsl.ts` | puts a kind's shader into the march at named places (`engine/volume/marks.ts`); a scene without a study compiles the plain text |
| `place.ts` | high above the disc, turned so that the default look is the old picture's |
| `debris.*`, `planetary*.ts`, `net.*`, `edge*.ts` | the kinds |
| `shells.*` | remnants and bubbles of the old sheets, drawn by the engine's own shells |

A kind gives `st_look(o, d, a, b, px, jitter)` in WGSL: what a ray gathers in up to 17 lights, in the object's own unit. The march calls it once a ray, where the ray passes the object's middle, and adds the light at that depth, behind the dust in front. Steps shift from frame to frame, so a view at rest gathers many times the looks of one frame.

`node tools/study/lab.mjs NAME OLD.f32 OUT.f32 CHANNELS` draws the shader alone, with the old program's parallel rays, and compares light by light. `tools/study/*.py` write the data files from the old programs. Results: `docs/ports/port-nebulae.md`.
