# engine

Parts shared by every kind of thing, as [`docs/modules.md`](../../docs/modules.md) describes them.

| | |
| --- | --- |
| `dist` | one format for distance along a ray, in TypeScript and WGSL |
| `kind` | what a kind is, in TypeScript and WGSL. How to add one: [`docs/adding-a-kind.md`](../../docs/adding-a-kind.md) |
| `rows` | from one declaration: how a record is written into the shared pool, and read here and in the shader |
| `fields/` | what kinds must agree on (height of the ground, water, climate, air): one owner each, changes in a fixed order |
| `items`, `choose` | what exists near by, where it is from the eye, and which level of it is drawn: no memory, so the way there cannot be seen |
| `place` | fills the ground round the eye, cell by cell |
| `jobs`, `crew`, `builds` | one queue for work in workers, one for work on the graphics card; the largest error on the screen first |
| `compose` | joins a kind's shader functions with what the engine gives them |
| `matter/` | what surfaces are made of, and the one law for the light that leaves them |

`matter/`: a **substance** (`substances.ts`) is a set of spectra with a source; a **material** (`row.ts`, 64 bytes) names up to four substances and a **family** (`families/`), the law by which they lie. `table.ts` puts both and the black body into the one buffer that `matter.wgsl` reads. Numbers of families and substances are places in their lists: add at the end. A film's index and its thickness are read; light through a thin thing (`thick_m`) and the material `below` are carried but not drawn yet.

Check the joined shader texts with `node tools/kinds/naga.mjs` (needs `naga`).
