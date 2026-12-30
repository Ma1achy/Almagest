# life-changes

Branch `cloud/life-changes`, from `pr/bones-2`. Three additions: a tree of life by address, matter cycles and dealings on the web of a place, and a solver for life elsewhere. Read "What is not joined" before relying on any of it.

## What works, and how to ask

Each command is `node tools/cli/almagest.mjs <verb> …`.

| ask | answers |
|---|---|
| `tree living 4.5` | every branch living at that age of the world (billions of years), with parent, birth, cause, places |
| `tree branch ID 4.5` | one branch: traits, body record, places, when and why it ended |
| `tree knock 4.5 --light 0.9 --since 4.4` | the change step by step: star, air, sea, places, food, branches, traits, people. Also `--water`, `--greenhouse`, `--without ID` |
| `tree … --kind BODY` | the same for a body of the visited star |
| `rounds rounds\|dealings\|sickness\|swings LAT LON --address BODY` | carbon, nitrogen, phosphorus; pollen, seed, partners, parasites; spread by nearness, water, bite, trade; hunter and hunted |
| `rounds wandering LAT LON LAT LON … --address BODY` | where migrants are, month by month |
| `elsewhere places 20` | seeded places with the reason for life or none |
| `elsewhere at KIND --place SEED`, `elsewhere system`, `elsewhere kinds` | one place; the bodies of the visited star; the kinds of place |
| `--imagined` on `elsewhere` | also try chemistries other than water and carbon; off by default |

How the tree works:
- A branch is named by its path (`guild:place/step-place+step-place…`). Its traits and body follow from its ancestors, the date and the world, so one branch answers without the others.
- Which places a branch holds comes from walking the dated events of the world (sills, sea level, crises, changes) in 4 Myr steps, cached each 64 steps. No populations are simulated, but it is a walk, not a direct lookup.
- Branches part when lands or seas are cut off, end when their places go or a crisis takes them, and neighbours fill what is left one step later.
- Bodies come from `branchGrown`, the maker the web already uses.
- Nothing before a change's date differs.

Places for elsewhere are records (`elsewhere/kinds.ts`). Ice thickness, tidal heat and the chemistry table are the ones already in the tree.

## One living world (seed 7) at six dates

| age Gyr | stage | warmth C | living branches by guild | born so far | ended | people, millions |
|---|---|---|---|---|---|---|
| 0.8 | slime | 5.8 | mat 5 | 5 | 0 | 0 |
| 1.8 | slime | 8.1 | mat 12 | 16 | 4 | 0 |
| 3 | reef | 10.9 | mat 13, weed 5, sifter 4, snapper 3 | 42 | 17 | 0 |
| 3.8 | forest | 12.9 | mat 13, weed 4, sifter 4, snapper 3, plant 7, rot 6, grazer 4, hunter 3 | 98 | 54 | 0 |
| 4.2 | complex | 13.9 | mat 11, weed 4, sifter 3, snapper 2, plant 7, rot 6, grazer 5, hunter 3 | 151 | 110 | 29 |
| 4.5 | complex | 14.7 | mat 13, weed 5, sifter 3, snapper 3, plant 7, rot 6, grazer 6, hunter 4 | 176 | 129 | 56 |

The tree of the land plants alive at 4.5 Gyr (branch, parent, born Gyr, how, places):

- `plant:0@827/882-3` from `plant:0@827`, 3.528, parted, land3
- `plant:0@827/921-4` from `plant:0@827`, 3.684, parted, land4
- `plant:0@827` from `the first cells`, 3.308, first, land5
- `plant:0@827+960-6` from `plant:0@827`, 3.840, filled, land6
- `plant:0@827+855-7+989-0` from `plant:0@827+855-7`, 3.956, filled, land0
- `plant:0@827+1057-7` from `plant:0@827`, 4.228, filled, land7
- `plant:0@827+1109-1` from `plant:0@827`, 4.436, filled, land1 land2

One branch asked alone, `grazer:0@827+937-0`: traits {"warmthC":25.99,"sizeClass":0.36,"dryness":0.22,"coat":0.05}; body 0.47 kg, walking.

## One dying, 19 branches end at 3.744 Gyr, and what fills the places

- before: weed 5 in 5, sifter 4 in 5, snapper 4 in 5, plant 6 in 8, rot 6 in 8, grazer 6 in 8, hunter 7 in 8
- in it: weed 3 in 3, sifter 3 in 3, snapper 2 in 2, plant 5 in 6, rot 4 in 4, grazer 2 in 2, hunter 1 in 1
- 12 Myr on: weed 4 in 5, sifter 4 in 5, snapper 3 in 5, plant 7 in 8, rot 5 in 8, grazer 3 in 8, hunter 2 in 8
- 40 Myr on: weed 4 in 5, sifter 4 in 5, snapper 3 in 5, plant 7 in 8, rot 5 in 8, grazer 4 in 8, hunter 3 in 8

Gone (first eight):
- `mat:8@162/170-9`: a crisis of the world
- `weed:8@654+754-8`: a crisis of the world
- `weed:8@654+754-8+772-11`: a crisis of the world
- `sifter:8@654+733-8+796-8`: a crisis of the world
- `snapper:8@654~702-8+738-10+754-8+796-8`: a crisis of the world
- `snapper:8@654~702-8+738-10+754-8+772-10+840-9`: a crisis of the world
- `plant:0@827+840-0`: a crisis of the world
- `rot:0@827+840-0`: a crisis of the world

Filling (first eight born after it):
- `mat:11@162+421-12+505-10+604-10+937-9` from `mat:11@162+421-12+505-10+604-10`, filled at 3.748
- `weed:8@654+937-8` from `weed:8@654`, filled at 3.748
- `sifter:8@654+733-8+937-8` from `sifter:8@654+733-8`, filled at 3.748
- `snapper:8@654~702-8+738-10+754-8+772-10+937-8` from `snapper:8@654~702-8+738-10+754-8+772-10`, filled at 3.748
- `plant:0@827/920-1+937-0` from `plant:0@827/920-1`, filled at 3.748
- `plant:0@827+937-6` from `plant:0@827`, filled at 3.748
- `rot:0@827+937-0` from `rot:0@827`, filled at 3.748
- `grazer:0@827+937-0` from `grazer:0@827`, filled at 3.748

## The star gives 10 % less from 4.4 Gyr, read at 4.5 (79 steps)

- **star**, starlight on the world, Earth units: 1.000 → 0.900. the change of the star or of the orbit
- **air**, mean warmth, C: 14.7 → 11.4. the warmth follows the light and the air, and weathering takes some of it back
- **air**, share under ice: 0.059 → 0.099. ice reaches down as far as the zone is colder than -10 C
- **sea**, sea level, m: 0 → -60. water goes into the ice or comes out of it, or there is more or less of it
- **places**, warmth at land0, C: 26.5 → 22.8. its zone and height in the new air
- **places**, warmth at land1, C: 19.7 → 16.0. its zone and height in the new air
- **places**, warmth at land2, C: 14.1 → 10.4. its zone and height in the new air
- **food**, plants grow on land, Pg of carbon a year: 93.9 → 89.5. warmth and rain on the places that still stand and hold plants
- **food**, plants grow in the sea, Pg of carbon a year: 8.1 → 2.9. light and warmth of the seas
- **life**, grazer:0@827+855-7+989-0+1039-1/1042-3: living → gone. the change of light, at 4.400 Gyr
- **life**, grazer:0@827+855-7+989-0+1039-1/1095-6: living → gone. the change of light, at 4.400 Gyr
- **life**, grazer:0@827+855-7+989-0+1057-7: living → gone. the change of light, at 4.400 Gyr
- **life**, grazer:0@827+855-7+989-0+1057-7+1109-0: living → gone. its line never came to be in this history
- **life**, grazer:0@827+855-7+994-5: living → gone. the change of light, at 4.400 Gyr
- **traits**, grazer:0@827+937-0 warmth it suits, C: 26.0 → 22.3. its home is warmer or colder
- **traits**, mat:0@162 warmth it suits, C: 28.3 → 24.6. its home is warmer or colder
- **traits**, mat:0@162+1039-1 warmth it suits, C: 16.9 → 13.2. its home is warmer or colder
- **peoples**, people the hunting and gathering would feed, millions: 56.3 → 53.7. food on the lands where there is game

Only some of each are shown; counts: star 1, air 2, sea 1, places 13, food 2, life 27, traits 32, peoples 1.

## Twenty seeded places (seed 5, imagined life off)

| kind | outcome | what is seen | why |
|---|---|---|---|
| ice-sea | small | films on the underside of the ice and crusts at the vents | water-carbon could, and began: 0.00012 W/m2 of food, enough for small life alone |
| kneaded-moon | none | nothing of life | the pressure is too great |
| deep-rock | none | nothing of life | it is too cold at every hour |
| cloud-deck | small | a tint in the cloud | water-carbon could, and began: 1.6e+2 W/m2 of food, enough for small life alone |
| methane-lake | none | nothing of life | there is no water; no P, S to build with |
| high-pressure-ice | none | nothing of life | no P, S to build with |
| rogue | none | nothing of life | there is no water; the liquid stood 0.0 Myr, too short |
| comet | none | nothing of life | the liquid stood 3.2 Myr, too short |
| snowfield | small | mats on wet ground | water-carbon could, and began: 2.8e+2 W/m2 of food, enough for small life alone |
| written | large | living things large enough to see, with mats about them | water-carbon could, and began: 2.4e+2 W/m2 of food, enough and long enough for large bodies |
| ice-sea | small | films on the underside of the ice and crusts at the vents | water-carbon could, and began: 0.00016 W/m2 of food, enough for small life alone |
| kneaded-moon | small | films on the underside of the ice and crusts at the vents | water-carbon could, and began: 0.0039 W/m2 of food, enough for small life alone |
| deep-rock | none | nothing of life | the water is too salt or acid, activity 0.560 |
| cloud-deck | small | a tint in the cloud | water-carbon could, and began: 2.4e+2 W/m2 of food, enough for small life alone |
| methane-lake | none | nothing of life | there is no water; no P, S to build with |
| high-pressure-ice | none | nothing of life | no P, S to build with |
| rogue | none | nothing of life | the pressure is too great |
| comet | none | nothing of life | the liquid stood 3.3 Myr, too short |
| snowfield | failed | old mat layers turned to stone and a stain of dead pigment | it began, and the water went |
| written | none | nothing of life | there is no water |

## What is not joined

- The life web of a place still takes its species from the fixed lists with fixed birth and extinction dates (`era-list.ts`, `bases/flora.ts`). The tree stands beside it; no trait of the old kinds is handed down.
- A recorded change (`@lineage.light`, `.water`, `.greenhouse`, `.extinct`) reaches only the tree's face. The climate, waters, life and settlement faces do not read it. The knock-on to food and peoples is computed inside the tree, not by those systems.
- The tree runs on a seeded set of 8 lands and 5 seas (`seededAtlas`), not on the real terrain of the world. `atlasFromBarriers` turns the measured regions into the same form; nothing calls it yet.
- No test drives a change notice through a visit; the face relies on `facesFor` passing on `moved` from `ages` and `changes`.
- Rounds and dealings are worked out after the web is solved. Parasites report the energy they take but the web's numbers do not fall by it; a phosphorus shortfall is reported but does not cut growth.
- Mats, stains and coloured snow are words in the answer. Nothing draws them.
- `src/engine/simulate/web` is the cosmic web, so nothing was done there.

## Left

1. Make the web of a place take its kinds from the tree, then drop the fixed dates.
2. Feed `atlasFromBarriers` from the measured terrain.
3. Move star-light and water changes into the laws the climate and waters faces read, so one change reaches every system.
4. Let the phosphorus limit and parasites act on the web's solve.
5. A view for the tree and for places elsewhere.

## Needs

- A decision on 1 to 3: they touch files outside this job (`session/life-web`, climate, waters, minerals).
- Someone to judge the numbers marked PRIOR: crisis rate and severity, settling time of traits, parasite share, contact rates of sickness, food floor for microbes, chance that life begins, water activity drawn for places.

## Look at

- `makers/life/biospheres/lineage/tree.ts` (the splitting and filling rule), `traits.ts`.
- `makers/life/elsewhere/solver.ts`: the four needs and what counts as small or large.
- People at 4.5 Gyr come out at some 56 million hunter-gatherers; Earth is usually put near a tenth of that.
- Land plants grow some 94 Pg of carbon a year here (Earth some 56) and the sea only 8 (Earth some 48). The sea figure follows from the seeded seas and `productionGM2Yr`; both want checking.
- Kneaded moons and sunless worlds often fail on pressure: the sea is taken at the underside of the ice, and thick ice passes 1100 bar.

## Gone

Nothing removed. One change to existing code: `productionGM2Yr` in `biospheres/web.ts` is now exported.

## Checks

- `npx tsc --noEmit`: no error in `makers/life` or its tests. Errors elsewhere were there before this branch.
- Tests of the three additions (16) pass.
- `npm run rules`: no new place from these files. The new places it lists are in other folders.
- `npm run promises`: no new place when last run, before the last few small edits.
- `npm run validate:wgsl`: 297 files, 0 errors. No shader was changed.
- `help` lists `tree`, `rounds`, `elsewhere`.
- The full unit suite did not finish: it was stopped after one hour. In what ran, 41 files had a failing test.
  - A base run (cut off after ten minutes) and separate base runs of the fast checks showed the same failures where compared; the one in `repeats.test.ts` was this branch's and is mended.
  - `happenings/face.test.ts`: one test fails on the base too; the other timed out at ten minutes under load and was not rerun.
  - `files.test.ts` failed on the base alone.
  - Files the suite had not reached were not run.
- `every-verb.test.mjs` already fails on the base. It will also want an example and an effect in `tools/cli/inspect` for `tree`, `rounds` and `elsewhere`, which this job did not add (not its files).
- Nothing was looked at on a graphics chip: no change can be seen.
