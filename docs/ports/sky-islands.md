# Floating land: state for the lane "Alien lands"

Branch exp/valley-light, local. Old maker: cloud/alien-lands (acf744467). Commits, oldest first:

| Commit | What |
|---|---|
| 68a1a4779 | kind `floating-isle`: pieces, rock in beds, turf (`src/makers/ground/isles/{isles,net}.ts`, `src/kinds/floating-isle/`) |
| 1db543128 | where its trees stand (`src/makers/ground/isles/growth.ts`), the invented trees (`src/makers/flora/trees/invent.ts`) |
| 0c2815f30 | hanging vines and roots (`src/makers/flora/herbs/hang.ts`, `src/kinds/floating-isle/strands.ts`); `Land.floats` and `src/engine/isles-over.ts` lay islands over a world whose record asks for them; off by default |
| 73aaf2bb2 | mist as a field in the march of the air (`src/engine/body/shaders/mist.wgsl`, `src/engine/surface/mist.ts`, `Kind.mist`); it replaces 88038e931 |

The same branch also holds the valley, the bog, moonlight and an older copy of the sea from inside. The sea belongs to exp/sea-inside.

## Not done
- No picture of the islands has been drawn by the engine.
- The maker is TypeScript written after the old one, not the old program as a core. PORT-ALL.md rule 1 asks for the old code: compare first, and take the old maker whole where they differ.
- Trees are placed (13,339 stems in the scene) but not drawn. Near ones come from `treeOf` in `src/kinds/tree`, far ones from `patchesAt` in `src/kinds/far-wood`, which is committed on foundation-meadow (08f1face3). An island wider than a patch is cut into patches of 130 to 260 m; the hand-over is `handOverM`.
- foundation-meadow changed `src/engine/kind.ts`, `src/engine/surface/host.ts` and `src/kinds/tree/index.ts` as well: expect conflicts there.
- Things cast no shadow on mist, and mist none on things.
- No control in the interface for `Land.floats`.

## Checks that passed
Tests: isle-growth, floating-isle, mist, herb, host. Chrome's compiler refused 0 of 115 texts at 73aaf2bb2. The whole suite was not run.

Job for the first picture: view `dawn` of alien-lands-images, written as jobs-isles.json and pairs-isles.json; the coordinator knows where. Draw it small and paced first.
