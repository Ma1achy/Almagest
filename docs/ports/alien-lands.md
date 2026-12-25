# Alien worlds, lands and skies: what came from where

Imagined worlds. Nobody meets one who does not ask for it by name: a world is a record, `alienWorld({ id, cam })` of `src/alien/worlds.ts`, and its land carries the maker's name.

| Old branch | What | Old language | How it comes over |
|---|---|---|---|
| wild-worlds | nine worlds: limn, tethra, dyad, halyard, mere, salina, ebb, nox, aloft | TypeScript, drawn by a Rust tracer; air in Python | makers whole (`src/alien/old/wild-worlds`); the tracer's laws for its materials line by line (`src/craft/laid/dress.wgsl`) |
| alien-lands | six worlds, the eclipse meadow, the great forest by day and night, the fungus wood, a log at night, the belt of floating land | TypeScript | makers whole (`old/alien-lands`, `old/life-core`, `old/living-ground`) |
| studio-worlds | thirty places, each one idea | TypeScript; its sky pictures as well | makers whole (`old/studio-worlds`); what hangs in the sky becomes bodies and rings of the engine |
| studio-life | plants of fifteen places | TypeScript on other-life's kit | not yet |
| sky-islands | second pass of floating land | Rust | first pass only, by `src/ground/isles` (see sky-islands.md) |
| sea-islands | island on living floats | Rust (planet-ocean) | not yet |
| rock-world | the basin of dark CO2 | Rust and TypeScript | not yet |
| cloud-life | its sky | Python and Rust | not yet |

## How a place gets into the engine

The old makers fill one `Scene`: meshes, materials, copies, lamps, fog. The engine's copy of that kit (`old/living-ground/kit.ts`) only listens where the engine has a maker of its own: ground, water, trees and solids of rock are told, not made.

| Part of a scene | In the engine |
|---|---|
| ground, water | a piece of placed land (`src/alien/ground.ts`, `src/ground/makers.ts`): height and colour at a point by the old functions |
| trees | the tree kind and the far wood (`src/alien/stems.ts`) |
| rock that stands, balls, arches, foam | cut from its field at four levels (`src/alien/maker.ts`) |
| everything else that stands or hangs | laid scenes (`src/craft/laid`), kind `alien-things` |
| fog, falling water, the even mist of a view | the mist in the march of the air (`src/engine/surface/mist.ts`) |
| lamps | small lamps of things (`src/engine/surface/lamps.ts`); nothing throws a shadow from them |
| suns, giant, rings, globe | spheres and rings of the world's scene, where the old picture has them |

Cameras of the old pictures are kept in `src/alien/views.json`, made by `tools/alien/views.ts`.

## Unlike the old pictures

- Haze is one kind of grain a world, thinning as the engine's haze does; the old air had two layers of their own heights.
- The even mist of a wood is lit as if no tree stood in the sun's way.
- Lamps throw no shadows, and mist does not take up their light.
- Of the brood of lamps in one picture the 256 that count most are lit; far ones stand together.

## Proof

`tests/unit/alien-places.test.ts` holds heights, colours, things, suns and air to numbers of the old programs (`alien-places.old.json`).
