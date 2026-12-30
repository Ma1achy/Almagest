# Debug and developer tooling

Branch `cloud/tools-whole`, from `pr/bones-2`. Everything below was run on the twin. Nothing was looked at on a graphics chip.

## What works, and how to ask

Over MCP each line is `do` with the first word as `verb` and the rest as `args`.

| Ask | Answer |
|---|---|
| `face list` | the faces of the universe and which system gives each (72 here) |
| `face read climate 10 20` | every number of a face with its unit, whole and at latitude 10, longitude 20 |
| `face map ground heightM` | a latitude and longitude picture of one value, with its colour scale and legend |
| `face diff climate monthKelvin 10 20 --days 91` | what changed between two dates, as numbers and a picture |
| `face diff climate --against 2` | the same against another seed |
| `what 160 120 --why` | address, record and its bytes, the code that decided it, light parts, causes up to the web, and the saved changes that can be made there |
| `change ground at 10 20 2000` | a round hill of 2000 m on the visited world, one saved change |
| `undo`, `redo`, `changes` | now work after a ground edit |
| `flight record a`, `flight stop` | keeps each verb that moved the eye or the clock |
| `flight replay a`, `flight compare a b`, `flight show a`, `flight load a TEXT` | plays it again and says whether every bit is the same, or which values differ and by what share |
| `doctor`, `doctor --quick` | all checks, or all but the systems' own, with one summary |

A face is read by walking its value, and a map samples its `at(spot)`. A new face gets list, read, map and diff with no new code. Units come from field names (`heightM`, `sunlightWm2`).

## Proof

`tests/unit/ui/agent/tools-proof.test.mjs` passes, over MCP (about 9 minutes): seed 1, star `UnS 4P6B EHH4-KV-A1-Y`, world A1 with water; `water why`, `why`; climate, weather and waters compared over 91 days; ground at 10, 20 goes from 265.87 m to 2234.02 m and back to 265.87 m on undo; 10 seconds of flight in 6 inputs replays to the same bits in a newly opened visit.

The same bits need the recording and the replay to each start in a visit just opened and taken to the start. After other work in a visit, replay differs by a share near 2e-12 and says so.

## List

`node tools/cli/inspect/every-verb.mjs --on twin` asks each verb's example. From the first walk, before changes:

- **Answered:** most verbs.
- **Said not in yet:** `glow why`, `lens-ray`, `microlens survey`, `join-check` through a visit.
- **Off in a plain universe** (need `peoples` or `imagined`): `building`, `building-plots`, `enclosures`, `farmland`, `machine`, `machine-sites`, `settlements`. With `peoples=1` several of these, `good-views` and `infrastructure` gave no answer in 120 s.
- **Need a picture or a page:** `look`, `see`, `hand`, `faults`, `stamp`, `film`, `record`, `beside`, `copy`.
- **Failed on examples that pointed at nothing:** `things`, `good-views`, `landforms`, `long-lens`, `sense`, `fall`, `past`, `places`, `locked`, `cloud-column`, `cloud-view`. The addresses now point at the home world.
- **Failed by waiting:** `time`, `undo`, `redo`, `walk`. All but `walk` now answer, with `stillLate`.
- **Still failing:** `things` (nothing at its direction), `poses` (no life web at a galaxy), `cloud-view` (still late), `walk`, `diff` (the walker gives it file names that do not exist).

The second walk was stopped part way, when the peoples verbs made it too slow. The examples of `past`, `places`, `locked` and `boat-berth` were changed after it and have not been asked again.

**Repeats, not joined:** `what` and `pixel`; `facts` and `why` (one function, two names); `goto` and `go`; `walk` and `go land`; `stats`, `diff` and `compare`.

## Left

- Views and fields were not walked one by one, and doctor checks only by the fault test.
- Verb sentences and units were not reviewed verb by verb.
- A face's view is a flat picture. It is not drawn on the globe in the scene. A probe is latitude and longitude, not the pointer. Recipes are not compared, only dates and seeds.
- Inspector: no time in ms and no substance line.
- No new frame timeline. `profile frame` is what there is, and it does not say who asked for each job.
- A recording holds verbs, not held keys or mouse drags. A long one is over the 65536 characters one argument may have, so it cannot be loaded back.
- Old and new: `node tools/cli/inspect/beside.mjs VIEW --old REF|PNG --new REF|PNG --out sheet.html` already draws two builds or two pictures with numbers. Nothing was added. It was not run here.
- Doctor: the 9 core checks each have a planted fault. 23 system checks notice when nothing loads. 19 do not and are listed in `tests/unit/ui/agent/doctor-faults.test.ts`, a list that should only shrink. The `systems` line has no planted fault.
- A published build was not made, so loading on request only was not measured.

## Needs

- Body positions that depend on the date alone. A star system now keeps the last bits of the dates it has been through (`src/session/star-systems`). That is outside this job's files.
- A machine with a working software browser or a chip, for every picture verb. Here `look --on soft` timed out after 180 s.

## Look at

- `turn`, `lens`, `time`, `change`, `undo`, `redo` and `universes` no longer fail when the picture is still late. They answer and add `stillLate`. `changes list` no longer waits.
- On the twin, ground tiles at a world stay late, so verbs there can take 30 s. `--within 1` shortens it.
- The doctor's clock and memory checks could not fail before. Both can now.
- `face` may read every face: its card says `readsAll`, a new word in the plug contract.
- `npm run rules` gives the same counts as on the starting commit: 156 places, 129 listed, 27 new. None of the new ones is from this branch.
- `npx tsc --noEmit` has one error in `src/app/main.ts` and two in engine tests, all there before.
- Three tests in `tests/unit/ui/commands` fail here and on the starting commit: the doctor line in `verbs.test.mjs`, `page.test.ts`, and the examples in `parts/examples/tools.test.mjs`. `settling.test.mjs` passes alone and timed out once beside others.
- In `tests/unit/ui/agent`, `visit-proof.test.mjs` fails as it did on the starting commit (`gen why` with a kind that was not weighed). The rest pass.
- `npm run validate:wgsl` (297 files, 0 errors), `npm run promises` and `almagest help` pass.

## Gone

Nothing was removed.
