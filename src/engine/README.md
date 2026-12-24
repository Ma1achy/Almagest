# engine

Parts shared by every kind of thing, as [`docs/modules.md`](../../docs/modules.md) describes them.

| | |
| --- | --- |
| `dist` | one format for distance along a ray, in TypeScript and WGSL |
| `matter/` | what surfaces are made of, and the one law for the light that leaves them |

`matter/`: a **substance** (`substances.ts`) is a set of spectra with a source; a **material** (`row.ts`, 64 bytes) names up to four substances and a **family** (`families/`), the law by which they lie. `table.ts` puts both and the black body into the one buffer that `matter.wgsl` reads. Numbers of families and substances are places in their lists: add at the end. A film's index and its thickness are read; light through a thin thing (`thick_m`) and the material `below` are carried but not drawn yet.

Check the joined shader texts with `node tools/kinds/naga.mjs` (needs `naga`).
