# Small and dark

## Works, and how to ask

| Ask | Gives |
|---|---|
| `small list [ADDRESS]` | belts, rings, comets and the nearest free worlds of a star |
| `small find NAME` | address and mark; the visitor does not move |
| `small at NAME or ADDRESS` | place, size, mass, gravity, stuff, shape |
| `small why NAME or ADDRESS` | causes |
| `go NAME or ADDRESS` (in a visit) | flies there from where the eye is, without a cut |
| `doctor ADDRESS` | a piece stands where its body record does |
| field `planet.ringEdge` | outer ring edge in planet radii |

Names: `Comet Hiva`, `Rock belt A~2 1000` (belt, rank by size from 1), `Duck Egg ring 1`, `Wanderer Hapave`.

A torn moon's ring now ends where the moon could not hold together, from its density and strength. The clamp of 2.4 radii is gone.

## Checked

- `tests/unit/session/deep-field/small/proof.test.ts`: all four found by name and flown to from the star, in small continuous steps; `go` by name for one belt block. About three minutes.
- `small list` and `small why` through the CLI on the twin. `go` was not tried through the CLI: the twin's first picture did not come up here.
- `npm run rules`, `npm run promises`, `validate:wgsl`: no new faults. `tsc`: 3 errors, all on the base too.
- 16 tests fail the same way on the base (verbs, settling, galaxy clock, field register, facts, plug checks). `ages/journey.test.ts` and one `repeats.test.ts` case (`kinds/life/microscopic/inward/ladder.ts`) also fail without these changes.
- No graphics chip: no picture or speed was looked at.

## Left, waiting on files of others

- Standing on a belt block or ring piece in the picture. `pieceBody` (session/deep-field/small/body.ts) makes the body record; the visit's system has to take it.
- Seeing and standing on a free world. The eye arrives where it is, and nothing is drawn there.
- The eye does not ride a piece or wanderer after arrival while the clock runs.
- Comet tails: the bare picture draws the ion line only. The dust tail is numbers only.
- Haze to block as one drawn chain was not checked. Pieces show as marks from one pixel up.

## Needs

- `session/star-systems/system.ts`: a way to open a body into the visit's record (`pieceBody`), kept across rebuilds; and a host for a free world (its bodies are `births` at its address).
- `engine/simulate/worlds/scene.ts`: a frame that rides the chosen piece.
- `search/find/verb.ts` or the facts face: ask `session/deep-field/small/find.ts`, so that plain `find` sees these.
- `core/physics/matter/substances/tables`: a row `icy small moon` (ice .94, tholin .03, tar .03), and for each asteroid row the cohesion of its rubble and the thermal inertia of its loose surface. They stay in `small-bodies/substance.ts` until then.
- `tools/cli/inspect/verb-effects.mjs`: an entry for the verb `small`.

## Look at

Universe 1, date 0, star `10/273/448/247/0>0/0/0/0/14084`:

- `go Comet Hiva` (at 12 au, weak activity)
- `go Duck Egg ring 1`
- `go Rock belt A~2 22328849189` (a 150 m block)
- `go Wanderer Hapave` (nothing drawn yet)

## Changed outside my folders

- `universe/ages/system.ts` and `core/physics/orbits/roche.ts`: the torn-moon edge.
- `relief.ts`, `session/star-systems/world.ts`, `search/field/space/small.ts`: the import path of the substance table.

## Gone

- `src/makers/cosmos/small-bodies/stuff.ts`, last in 8f5f4df9. Its unused `code`, `name` and `minerals` columns went with it.

## Numbers that changed

- Reflectance of small bodies is the shared table's curve, on its wavelengths. Albedo at 0.55 µm: S .21 to .19, C .055 to .05, X .16 to .17, V .34 to .31, E .44 to .45, D .045 to .042, A .24 unchanged.
- Torn moons: rings may reach past 2.4 radii (3.76 seen) or stop well inside it for a small strong moon (1.55 seen). The date a moon is torn moves with the same law, later for small moons. A ring that would end inside 1.1 of its inner edge is not made.

## Noticed, not changed

- The largest unnamed belt "block" can be 2000 km across (the belt's power law).
