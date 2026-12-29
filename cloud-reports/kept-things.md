# kept-things

## Works

One placement rule, `src/core/random/placed.ts`: a record with one home is walked to by the universe's
seed and its own name; a record met by chance is drawn by the world's own seed.

| What | How to ask |
|---|---|
| 8 kept places and 237 atlas globes, each with a home star in every universe | `laid kept`, `laid kept little-system`, `laid at ADDRESS` |
| The real sky over universe 1, or over any universe | setting `laid-records.realSky`: 0 off, 1 universe 1 (usual), 2 any |
| Atlas worlds met by chance on worlds that fit them | `atlas meet [world]`, `atlas on [body]` after `go star` |
| Land, life and people of an atlas world (life and people only when their settings are on) | `atlas page ambry` |
| How often atlas worlds are met | setting `atlas-worlds.met`, 1 usual |
| Small finds, by each world's seed | not asked for by name |

The `laid` face answers kept and atlas homes with a whole `StarSystem`.

## Left

- Nothing on the page reads the `laid` face or `atlasOn` yet, so these places do not stand on the page (Needs 1 to 3).
- #177: the other hand-made places (the makers' sites, ages, works) have no address yet, and there is no count of
  places that open. They wait on Needs 1 and 4.
- #196: life and people of a met world are records. The ground takes the life seed (`planet.imagined`); no maker
  builds the peoples of the atlas. 19 worlds have no ball and are never met. `mix.ts` is still not called.
- No new map field: the existing real-sky share field stands.
- `old/little-system` is not on origin. The 17 worlds are the record that stood in this branch, unchanged.
  Its voyages and commentary are in neither, and are not taken over.
- A rare atlas world may not turn up in the 4000 systems `atlas meet` tries (`ambry` does not in universe 1).

## Needs

1. `src/session/star-systems`: take `laid` for the visited address and use `record.system`.
2. `src/session/star-systems/works.ts`: pass the universe's seed to `nodOn` and `lonely`. Until then the five
   unique finds stand by universe 1 everywhere.
3. Where a body's ground is made (`src/session/star-systems`): ask `atlasOn(system, body, how)`
   (`src/guide/atlas/meet.ts`) and grow `land` when it answers, through a face.
4. `src/ui/search/by-name.ts`: list the laid places, and give `atlasScene` `landedOn(world, settings).land`.
5. `src/makers/shared/records/families/atlas-worlds.json` looks like a second copy of
   `src/guide/atlas/data/worlds.json`.

## To look at

No graphics card here, so no picture or speed was judged. Addresses at moment 0:

| Universe | The little system | First atlas world `atlas meet` finds (system, body, id) |
|---|---|---|
| 1 | `10/273/448/247/0>0/3/0/0/2401770344` | 530994842, AB1-a, welt |
| 2 | `10/273/448/247/0>0/3/0/0/4055196144` | 360220711, A4, necklace |
| 3 | `10/273/448/247/0>0/3/0/0/3986151456` | 523352171, A2, pop |

Proof in tests: `tests/unit/guide/atlas/laid.test.ts`, `tests/unit/makers/shared/laid/face.test.ts`.

## Checks

- Guide, laid and search tests pass. 10 tests under `tests/unit/session` fail the same way on `pr/bones-2`.
  The whole unit suite was not run.
- `npm run rules` reports what it reports on `pr/bones-2`; only the bare page's source size grew, by 474 KB
  (the atlas records). `npm run promises` and `npm run validate:wgsl` pass.
- `npx tsc --noEmit` has errors in three files this work did not touch.
- `doctor` did not finish within 120 s here, so its new lines were not read from the command line.

## Gone

- `src/makers/shared/laid/finds.ts`, a second find rule. Last in: 8f5f4df9
- The second seeded draw in `src/engine/simulate/nods/rule.ts`. Last in: 8f5f4df9

## Numbers that changed

- Kept places moved from star slots 1 to 8 to slots drawn from the universe's seed, so that one rule places them.
- Which world holds which find, and `homes.json`, changed: finds are drawn by each world's seed through the
  shared draw, not by a fixed seed 1 and a draw of their own.
- The `hidden` and `find` layer left the `laid` face.
