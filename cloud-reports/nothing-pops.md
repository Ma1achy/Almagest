# Nothing pops

One flight, 12 million parsecs above the start galaxy down to 12 km over a rocky world, 521 pictures of 50 ms, six workers.
Workers count the estimates of their jobs, so the numbers are the same on every machine; what is made is really made.

| Flight | Late, pixel-seconds | Holes | Made | Taken from disk |
|---|---|---|---|---|
| Cold, before | 8,093 | 6 | 2,135 | 0 |
| Cold, now | 3,182 | 0 | 2,126 | 0 |
| Warm, before | 350 | 0 | 34 | 0 |
| Warm, now | 5.3 | 0 | 6 | 0 |
| After a reload, before | 8,093 | 6 | 2,135 | 0 |
| After a reload, now | 151 | 0 | 2,010 | 117 |

The 2,010 pieces made after a reload are ground patches of 2 ms each. They are below the 20 ms from which work is kept.
463 patches of about 2,000 came with some of their detail already due, a mean of 9 % of the step to them.
Lateness counts the work asked for as `screen`, `standing` and `going`. The older counter left `going` out, so galaxies and web tiles never showed.

## What works and how to ask

- `pops visits` flies cold, warm and after a reload. `pops all` flies the five standard ways and these.
- `ahead` says by maker what was made, kept, used again, made in vain, and late in pixel-seconds, and what is ready, coarse or missing now.
- View `work-queue/ready` marks ground pages and open galaxies green, amber or red. No picture of it was looked at.
- `tests/unit/session/flight/flown.test.ts` holds the budget, with the first numbers above the present ones.
- Kept on disk: every job that a page can reach and that takes 20 ms or more. `tests/unit/engine/run/jobs/dear-work.test.ts` fails a new one that is not. The list of exceptions is empty.
- The store lives in a worker of its own. The key is build, maker and question; the question holds seed, address, date and recipe. A build with changes that are not committed keeps nothing.
- Room on disk: a quarter of what the browser still gives, at most 1 GB, 256 MB without a figure. The least worth goes first.
- Named answers: absent, denied, blocked, unreadable, unwritable, full, unsized, uncopied. If the store's worker is lost, readers are told and the work is made.
- Two tabs share the store under a browser lock.
- Reads of the store hold no maker.
- While nothing else is asked, guesses may use all workers but one. A guess that cannot be called back takes a third of them at most and is no longer than 5 s.
- The start galaxy is made while the title stands. A galaxy that grows towards the eye is asked for 7.5 s before it is needed.
- A chosen world, and every world of the system one is in, gets its globe and six faces ahead.
- A globe starts at 3 pixels. The ball stands until all six faces are there.
- Ground patches grow out of their parent by their size in the picture, in steps of a sixteenth. A still eye has nothing left to do.
- The shaders of the light picture are compiled behind the first whole picture. The parts of the picture were already compiled when the device opens.

## Page's thread

Nothing is made there, and it no longer copies finished work. What arrives, measured on Node: a globe 1.6 to 2.5 ms, a patch 0.03 ms (at most 64 at once, 2 ms), a whole page 0.27 ms.
Not measured in a browser.

## What is left

- One ledger is not finished. Handed over: galaxies, first stars, web tiles, plant skeletons, placed cells, solids, field pages, grounds. These still keep their own:
  `simulate/surface/level/mesh.ts` (32 MB in each worker), `planet-sites/living/ground/relief.ts` (2 globes, page and workers), `planet-sites/land/ground/held.ts` (12 grounds), `kinds/land/planet/giants/look.ts` (3 maps), `galaxy/scene/edit-cache.ts` (star histories), `run/fields/near.ts`, `universe/web/coarse-field.ts`, and many small tables of up to a few hundred entries.
- The web's tree and the drawn galaxy hold working copies beside the ledger's; their bytes are not in its sum.
- Finished work is copied once in the frame's worker on its way to the store, up to 20 ms for the largest galaxy. A maker could hand it over itself.
- Blending by size is done for ground patches alone. Galaxies, plants and globes still change level whole.
- Nobody calls `anticipate` for a planned route, a search result or a bookmark. A chosen body does.
- Compiled shaders are not in the ledger, and nothing orders them by what is near.
- The flight keeps some 70 web tiles instead of 2,000, and its world has no climate map.
- Stands, rivers and the sea's light are not kept: their answers were not shown to depend on their question alone.

## Needs

- The journey, search and map pages to call `session.anticipate({ route, search })` when a place is planned or rested on.
- A look on a graphics card at a landing, for the blending and for the ball that gives way to its ground.

## Look at

- `src/engine/run/jobs/queue.ts`: `read`, `finish`, `mayStart`.
- `src/session/things/ground.ts`: `blend`. `src/kinds/land/planet/land/ground/ask.ts`: `detailShare`.
- `src/app/storage/work.worker.ts`, `src/engine/run/memory/port.ts`.
- Small edits outside this job's files: `engine/render/frame/{render.gpu,foresight}.ts`, `engine/render/debug-picture/pass.gpu.ts`, `engine/render/level/{world,galaxies}.ts`, `kinds/land/planet/{requests,land/ground/ask}.ts`, `kinds/land/{hanging-rock,thrown-melt,loose-stones,crag-pieces}/world.ts`, `kinds/life/{fern,tree}/world.ts`.
- Memory for finished work went from 64 to 256 MB on a computer and from 16 to 32 MB on a phone, and from one minute to ten. That is a choice made here.

## Checks

- `validate:wgsl`, `promises` and `almagest help` pass. `rules` names 27 new places, the same 27 as the branch had before this job.
- `tsc` names two faults in tests that were there before (`minds/inventory.test.ts`, `farmland/face.test.ts`). The one in `app/main.ts` is mended.
- The whole test suite was not run: it did not finish in 25 minutes. Run were `engine/run`, most of `session` and `app/flight`, `kinds/land/planet`, `kinds/land/weather`, and `engine/render/{level,web,gpu,frame,memory,crowds,debug-picture,matter/surface}`.
- What fails there also fails without this job: "no tall wood" in `run/things` and `run/level`, four in `session/field/choices`, `galaxy-clock`, the first load of 913 kB, `soft-browser`, and three files of `land/ground` that do not load. `world-fields/weather/tiles.test.ts` hangs now and then with and without it.
- No browser and no graphics card was used, so the store's worker, the locks and the shaders ran only against stand-ins.

## Gone

- The page's thread copying finished work to and from its database.
- Blending for 0.4 s after a patch arrived.
- Counts of 16 and 600 galaxies, 48 solids, and skeletons out of the picture, each kept beside the memory.
- The pit drawn for a world's unmade faces on the live page.
