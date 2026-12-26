# Materials

What every surface in the engine is made of. Code: `src/engine/matter/`. 24 December 2026.

Made on `cloud/engine-materials` and joined to the main line on 24 December. Where both had a substance, the engine's own was kept: aluminium, gold and moss. Moss as a film on stone is `moss coat`, clean mortar is `clean lime mortar`.

## In short

- **10 families, 75 substances, 43 named kinds**, and an endless maker (`material(seed, place)`). A kind is a row of numbers, 64 bytes. No kind has code of its own.
- One law of years for all of them (`age.ts`).
- Every family is written twice, in WGSL and in TypeScript. On real WebGPU (software adapter) 99 % of 4096 points agree within 0.0013, and 3 of them, on borders, differ by more than 0.01.
- Colour, openness and total roughness hold from 0.1 mm to 30 m a pixel for every kind, new and old: colour within 8 % (a leaf 12 %), openness within 0.06.
- **Looks:** fresh judges, shown panels without names, named 31 of 43 kinds at the first guess (27 before the last mends). They called 21 of them nearly a photograph and **none a photograph**. The judges were language models that see pictures, three a round, two rounds; no person has judged.
- **No spectrum is measured.** All come from memory or from tables of ours that were typed from memory.

## How it works

```
seed, place ── material() ──┐
named kind ──  KINDS.x()  ──┴─> row, 64 bytes ─> mat_young: the family lays its pieces ─> mat_aged: years ─> Matter ─> light
```

| File | Holds |
|---|---|
| `laws.ts` | hash, noise, bumps, cells, patches, lines, and how each goes over into its mean |
| `families/` | `grains` (loose pieces), `rock` (crystal, layered, ice), `laid` (courses, sawn), `skins` (coat, metal, leaf), `plain` |
| `age.ts` | what years do, for all families |
| `substances.ts` | spectra, with where each comes from |
| `kinds.ts` | the named materials |
| `endless.ts` | seed and place in, row out; `between` two rows |
| `tiles.ts` | flat patterns kept instead of worked out again |

**From far.** Three rules keep a surface the same at any distance:
1. A pattern of size s is drawn whole when it is three pixels wide, and is gone at one. Its place is taken by its mean, whose constants are measured in the tests.
2. Slope that is lost goes into roughness: `rough² += lost slope²`.
3. A line gives a pixel its exact share, however thin it is. So a joint does not break into dots.

**Noise stands askew.** A floor at z = 0 cuts a grid of noise exactly along its planes, where the noise is strongest: a share of 15 % became 19 %. The grid is turned, so no wall or floor can lie along it.

**Years.** From `Cause` and the seven answers of the row:

| Answer | Does |
|---|---|
| life, water, on a film that grows (rust, lichen, moss) | spreads from spots with an edge and a thickness, up to all |
| water, on a film that does not (dirt) | lies thin and evenly, in faint runs down steep faces |
| wind | dust on what faces up |
| time | tarnish and greying, by the square root of age |
| touch | takes the film off at edges, makes them paler AND smoother |
| radiation | pits: rougher and darker |
| heat | **nothing yet** |

A coat also comes off by age, and shows what is under it; the soft wood of old boards sinks between the rings.

## Add a kind

One line in `kinds.ts`: substances with shares, sizes in metres, the family's own numbers (their names are in `Family.numbers`), a film and what it answers to. Give its width in `SHOWN` (`tools/kinds/matter-sheets.ts`); if it lies on the ground, add it to `lying` in `tests/unit/engine/kinds-pass.ts`. Then:

```sh
npx vitest run tests/unit/engine              # about 20 s
node tools/kinds/matter.mjs <folder> side     # look at it; also: more soft distance ages wet seeds endless
```

A film must be opaque where it is whole (`film(um)`), and must answer to something, or new things are dirty. The tests catch both.

## Add a family

1. A file in `families/` with `id`, `numbers`, `wgsl` and `twin`; its place at the END of the list in `families/index.ts`.
2. Use the laws. Never a colour, never free noise as dirt, and every pattern goes through `shows`, `patches`, `line_of` or `bumps`.
3. At least one kind. The tests then ask for nothing more: means, twin, range.
4. `node tools/kinds/naga.mjs`, and `node tools/kinds/matter.mjs check` for the twin on real WebGPU.

The interpreter of the tests has two faults to write around: `name.field` as an argument inside a constructor (take it out first with `let`), and a `for` without its first part.

## How the other makers switch over

1. Choose the kind by name (`KINDS.brick(seed)`), or make a row with `made(...)`; put it in your record as a `material`.
2. In `K_matter` call `mat_at(row, p, n, fp, Cause(edge, own, up, age))`: p in metres **at rest**, z upright. Courses lie along z on walls; form 1 of `sawn` stands.
3. Delete your colours, your roughness, your noise and `wearOf`. Real pieces (a stone drawn as a body) take the substance of the piece: `crystal` or `layered` with `own` from the piece, not `courses`.
4. `edge`: 1 at a worn edge. `age`: share of its life, from the clock.

## Cost

**These are counts, not timings. Nothing has run on a graphics chip.** Reads of the hash (about 12 whole-number operations each) for one look, smallest and largest kind of the family, years included:

| Family | 0.3 mm a pixel | 3 mm | 3 cm | 0.3 m | 30 m |
|---|---|---|---|---|---|
| grains | 86-126 | 56-107 | 0-86 | 0-8 | 0 |
| crystal | 61-104 | 40-104 | 24-48 | 8 | 0 |
| layered | 85-114 | 77-106 | 37-77 | 8-13 | 8 |
| ice | 105 | 97-105 | 89 | 73 | 0 |
| courses | 60-120 | 44-113 | 28-64 | 0-24 | 0 |
| coat | 62-127 | 62-127 | 32-111 | 0-56 | 0 |
| sawn | 74 | 58 | 24 | 7 | 7 |
| metal | 64-128 | 64-112 | 48-76 | 0-8 | 0 |
| leaf | 65 | 40 | 0 | 0 | 0 |

So a near surface costs about 100 hash reads a pixel, a far one almost none; no texture is read. A full picture of near ground at 3024 x 1890 would be 570 million hash reads a frame. Whether that fits in a frame on a laptop chip is **not known** and must be measured first.

**Memory:** 64 bytes a material, 64 a substance, 4 KB for the black body: under 10 KB for all of this.

**Tiles** (`tiles.ts`) are the way out if near ground is too slow: grains and courses only, 8 bytes a texel, 128 x 128 texels, 256 tiles = 32 MB, at most 8 made a frame, the largest on the screen first. A tile is young matter; years go on after, so one serves every age. What is not ready is drawn from the row. **The host does not use them yet.** It must bind the store, collect the tiles in the picture, run `bakeCode()` and call `texel_matter` then `mat_aged`. The bookkeeping is tested, and the bake has run on software WebGPU: of six tiles 6 in 786 432 bytes differ from the twin by more than 2 of 255 (`matter.mjs check`).

## On the ground

Switched off by default: a land says `close: true` (kinds/planet/land/relief.ts), and only then are its shader text and its buffer there (the part `close` of the trace, `kinds/planet/land/close.ts`). Close by such a ground is made of these rows too (`ground.ts`, `kinds/planet/land/shaders/ground-matter.wgsl`); there is no second way. The pages of the ground say, from the place's history, which soils lie there and how much of each; `groundRows` says how each is built on that world: its pull, its age, whether there is air to carry sand and rain to round stones.

- Where a pixel is narrower than 0.6 m, soils lie in patches beside one another instead of being mixed, and each has its grains, crystals or beds. Level bedrock shows its joints, steep bedrock its beds. Pebbles finer than a hand lie over it, as many as the pages count.
- Each soil's colour, openness and roughness are taken over the mean of its own row. So the mean of the ground stays what the pages give it, at every distance.
- Heat and the horizon go by the slope of the pages. Only the light sees the grain.
- Patterns are counted from cubes of 512 m, so that a place is exact to 0.03 mm. Where two cubes meet, stones are cut along a ragged line.
- It changes the normal, not the height: a joint is shaded and has no depth, and a pebble throws no shadow.
- Leaves have no row yet and stay plain.

**Tiles are not switched on here.** They give the same picture faster, or not: that is not known. One picture at eye height would need some 150 to 200 tiles a soil at 1600 x 900 and 480 to 640 at 3024 x 1890 (counted for level ground), 128 KB each, and one more texture in the trace. Time the ground without them first.

## What the engine must build, most useful first

1. **Time one full picture of near ground** on the real chip, then decide on tiles.
2. **A sky that has a picture in it, for smooth things.** `matter_sky` takes one mean light. So glaze, polished marble, brushed metal and worn steel look like flat grey paint, which every judge said. No row can mend that.
3. **Light through** (`thick_m`): done for thin things (leaves, petals, cloth) since the join on 24 December. Ice, snow, salt and marble, which are thick, still glow nowhere at their edges.
4. **Shadow in the relief.** Pieces shade themselves but cast nothing on their neighbours. Height is not in `Matter`; one number more would allow it.
5. **Gleam along one way** for brushed metal, cloth and hair: `Matter` has one roughness.
6. `Cause` knows an edge but not a hollow, nor what drips from above. Runs under a sill or a rivet need one more number.

## Faults

- Not a photograph yet, by any judge. What they say most: detail lies too evenly; no gloss; one kind of stone is too like the next.
- Named wrong: laid stone (seen as old brick), heat tiles, copper roof, salt crust, porphyry, painted hull, asphalt (gravel), rusted iron (rock), dry mud, brushed aluminium, marble, ashlar.
- Large stains on dirt runs do not know where one block ends.
- `flat_of` changes its axis at 45 degrees: courses and grains show a seam on round bodies. Rock, ice, metal and coats without plates have none.
- Shares fall under a pixel as their mean, but roughness of two very different surfaces side by side becomes one middle roughness.
- A leaf is up to 12 % off its mean near by, not 8 %: since light goes through it, its veins stand out more, and the mean of the veins was fitted without that.
- `between` changes a substance in one step at the middle when the two rows do not share it.
- The endless maker makes natural ground only: no people's plaster, no beast's coat, nothing under `imagined`. No score of taste; nothing is thrown out.
- Families still missing: weave and rope, glass, foil, skin, scale, feather and fur, shell and horn, bark, fungus, living light, liquids, thatch.
- Not from this work: three tests of the whole suite fail here and in the same way on `foundation-next` c498408d (merger flux in `splat.test.ts`, barred gas in `ism-continuity.test.ts`, browser refusal in `soft-browser.test.ts`).
- The offline makers were read for numbers and ways; no pair of OLD and NEW pictures was made, and no maker has switched over.

## Of the catalogue

| | |
|---|---|
| Entries in the catalogue | 654 |
| Made here | 43 kinds |
| Named by a fresh judge | 31 |
| Weak | 12 |

## Where numbers come from

| What | From | Kind |
|---|---|---|
| Minerals, lichens, moss, 0.45 to 0.65 um | `cloud/ground-close` `src/kinds.rs` | from memory there |
| White paint, red lead, burnt clay, leaf, black silica | `cloud/spacecraft` `src/mats.rs` | from memory there |
| Six grounds | `kinds/planet/land/spectra.ts` | from memory, it says so |
| All others, all beyond 0.7 um, metals' n and k | general knowledge | PRIOR |
| Thermal inertia of brick, granite, ice, dry sand, iron, steel, aluminium, copper | [thermal effusivity tables](https://en.wikipedia.org/wiki/Thermal_effusivity), seen as a search result | SECONDHAND |
| Bumps as length to the 0.8 on broken rock | `cloud/rock-look` `makers/land/land-kinds/matter.ts`, which names Bouchaud | from memory there |
| Pebbles, boards, brick and stone sizes | the offline makers' records | OURS |

The planned 30 sources were **not read**: the machine could not open the sites, and searches gave names without numbers.

### Downloads to ask for

To replace first, each a small table: iron, aluminium, copper and gold (refractiveindex.info: Johnson and Christy); ice from 0.2 to 30 um ([Warren and Brandt 2008](https://atmos.washington.edu/ice_optical_constants/)); minerals (USGS spectral library); brick, plaster and stone ([Karlsruhe library of urban materials](https://publikationen.bibliothek.kit.edu/1000098762/43042164)).

## Pictures

On `cloud/engine-materials-images`. Drawn by the engine's own shader in software WebGPU, in a plain sun and an even sky, one look a pixel.
