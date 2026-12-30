# life-placed: one census and one placer for what lives

## What works

One census answers what lives at a place and a date, and one placer hands it out as cells.

- Census: the life web's species (trees, bushes, mats, fungi, insects, spiders, reptiles, amphibians, beasts, reef, weeds, plankton, swimmers, imagined natives) plus records the web lacks: herbs and grasses (the herb table), mosses, lichens, seaweeds of the shore, films and soil crusts (small-green/kinds.tsv), fruit bodies (fungi/needs.tsv). One form of record for all: medium, motion, season habit, height, width, how many stand together, drift size, life and fall in years.
- Needs: the web's (warmth, months, rain, light, soil, salt, depth, gravity, pressure, oxygen) and, for the added records, water, light under the canopy, warmth, coldest month, soil, slope, salt spray, shore, host trees, fall in warmth before fruiting. Neighbours share the ground by how well each does.
- Life adrift in the air of a giant (the aloft law, its air derived from the body) and cells in rock without air (depths where water stays liquid). Both only with imagined life on.
- Cells: cube-face cells. Base cell about 2 km. Coarser cells are sums, finer cells split the whole number of their parent by drift noise and the neighbours' censuses, so sums are exact and there is no hard edge or even sprinkling. Same answer in any order.
- Single ones: id, direction, age, size by age, fallen predecessor, taken. Each lives its own cycle by date, so age, fall and regrowth follow from the date. What a person took is a saved change and grows back with the next generation.
- Seasons: one law from the months at the place: leaf share, turned share, growth. Fruit bodies follow warmth, wet and falling warmth.

## How to ask

- Verbs, at a body: `life crowds LAT LON --cell M --address BODY`, `life ones LAT LON --cell M --address BODY`, `life take ID --address BODY`.
- Code: face `crowds` (src/session/life-web/crowds.ts): `cellAt(spot)`, `census(spot)`, `cell(cell)` for counts, `ones(cell, leastHeightM, most)`.
- The laws: src/engine/simulate/life/census.
- Proof: tests/unit/engine/simulate/life/census.test.ts (ten climates and a giant, three levels with equal sums, any order, single ones, takings, seasons, days) and tests/unit/session/life-crowds.test.ts (through the faces).

## What is left

- Nothing draws from the crowds yet (the things-drawn job). Fungi, small animals and seas still draw at named places (kinds/life/*/world.ts), and plants still draw from their own tables (flora/sites, tree/sown.ts, one autumn look). Those switch over when drawing takes crowds; `season.ts` gives it the leaf and colour.
- Not carried over: old reef zones (port-creatures), herb and tree variation (grown-worlds), Rosse reptile body records. Reef zones now come only from the web's depth and light needs. Reptiles are what the web lists.
- The new verbs were not run by hand through the CLI: reaching a living world in a twin visit was not found. The face was run in a test on a made system's sea world.
- Cells wider than 16 base cells are refused; planet sums stay with the life web.
- A body without air takes one heat reading for the whole globe.
- Fallen ones are only the previous generation of a standing slot; a fire or storm does not fell them.
- A single one's id names its cell and number: if the census at that cell later counts fewer, the highest numbers go.

## Needs

- A species record field for slope, wind and group, so the census can stop holding the small name sets (annual herbs, mosses, herbs listed elsewhere).
- A pH and a wet-hours reading from minerals and weather: the coat rows carry pH and it is unused; wet hours are taken as the ground's wetness.
- A species list per face of a giant if drawing wants bands by latitude.

## Look at

- New folder src/engine/simulate/life/census (nobody to ask). It may belong in makers.
- Nothing outside the job's folders changed, besides tests and this report. session/life-web/plug.ts and at.ts gained the face and verbs.
- The web puts trees ("bough", grown natives) in the polar climate of the test. That is the web's judgement and was left.
- Failing before this work, on pr/bones-2: three biosphere tests (face, lives, web waters), three type errors (app/main.ts, two tests), 27 new rule places. None are in the files added here.
- No graphics card: no pictures judged.

## Gone

Nothing removed.

## Numbers changed

No existing number changed. New PRIOR numbers, each marked where it stands: company per social way, drift sizes, life and fall spans, phenology thresholds, coat cover, fruiting thread share, rock cell density, air of a body.

## Checks run

typecheck, rules, promises, validate:wgsl, `almagest help`, the new tests, the life-web, biosphere, session plug, agent-tool and root unit tests. The whole unit suite was not finished (the session, engine, app, names and guide folders together ran past 25 minutes and were stopped). Besides the failures above, three root and agent-tool tests fail the same way on pr/bones-2.
