# wild-worlds, ported

## What I found

Most of the three jobs was already in the repository before this run: `habitats/` (wild-worlds), `island-ecology/` (alien-lands), `local-ground/niches` and `isles` (niches, floating land). So this run measured it against the old programs, added what was missing from the job (seeded worlds), and put tests round both.

## The job's forms

| form | old | new | state |
|---|---|---|---|
| sea stacks, arches, streaked limestone | wild-worlds places (tethra) | habitats/places, solids | same. Arches come out of the tower solid; no separate arch law |
| sinter terraces, pools, fluted rims | stairs.ts, salina | habitats/stairs | same. My seeded terrace mesh is a height sheet, so it has no overhanging flutes |
| hanging islands, falls, drifting cloud | alien-lands islands, isle | land/local-ground/isles, island-ecology | same; off unless the recipe asks |
| giant fungi as woods, glowing undergrowth | alien-lands views, forest, sow | island-ecology | same |
| buttressed trees with lianas | alien-lands forest, hang, rope | island-ecology/forest, living-ground/plants | same |
| herds and flyers | herd.ts | island-ecology/herd | same |
| ring and planet in the sky | giant.py, plate.py picture | numbers only (width, eclipse, ring) | weaker: the painted giant is a picture file made by a Python tool, and nothing here makes it |
| one path from orbit to ground | descent.ts | none | missing |
| ebb tide clip, other clips, counts | tide.ts, clip.ts, cost.ts | none | missing (tools) |
| seeded worlds from star, air, gravity, rock, chemistry | named table only | makers/life/alien/strange-lands | new |
| life/biospheres, kinds floating-isle, hanging-rock, rock-roof | - | - | not changed; rock-roof already takes the cave from niches |

## Old function, new place

"Measured" means both programs were run and compared. The old alien-lands views are compared with the later copy of those files on cloud/wild-worlds, which is the one the repository holds; the cloud/alien-lands copy differs in plant kinds and tree distances (umbra and fungus placed about 40 % of things elsewhere against it).

| old file | old functions | new place | same or changed | largest difference |
|---|---|---|---|---|
| wild-worlds globe.ts | fbm bend weather soft sunOf ball row nrm | m/life/alien/habitats/globe.ts | same; `coverMap` not carried (it wrote a file) | 7e-4 relative |
| wild-worlds globe.ts | coverMap | not carried | not carried | - |
| wild-worlds grow.ts | plan flat planted kite ribbon line bag cord | m/life/alien/habitats/grow.ts | same | through the views |
| wild-worlds grow.ts | strew sheer | m/life/alien/habitats/strew.ts | same | through the views |
| wild-worlds land.ts | ridges | m/life/alien/habitats/ridges.ts | same | through the views and the ground test (< 1 cm) |
| wild-worlds land.ts | rolls beds drop lay sea blend skinOn | m/life/alien/habitats/land.ts | same | through the views and the ground test (< 1 cm) |
| wild-worlds land.ts | fan | m/life/alien-seas/rust/planet-ocean/src/alien/growth/grow.rs | same | through the views and the ground test (< 1 cm) |
| wild-worlds laws.ts | shineOf orbitFor halfWidth density push feelsLike leafLight eclipse wave boil pace under runOff glowFed blanket | m/life/alien/habitats/laws.ts | changed: shared core laws and constants | boil 0.97 K (1.3 %), others at most 7e-5 relative |
| wild-worlds laws.ts | year | src/guide/layers/system.ts | changed: shared core laws and constants | boil 0.97 K (1.3 %), others at most 7e-5 relative |
| wild-worlds laws.ts | tide | src/engine/simulate/worlds/grown.ts | changed: shared core laws and constants | boil 0.97 K (1.3 %), others at most 7e-5 relative |
| wild-worlds laws.ts | bagRadius bagLoad | core/physics/dynamics/buoyancy.ts (as buoyantRadiusM, payloadKg) | same | 4e-16 relative |
| wild-worlds laws.ts | kite | m/life/alien/habitats/grow.ts | changed: shared core laws and constants | boil 0.97 K (1.3 %), others at most 7e-5 relative |
| wild-worlds laws.ts | km | src/kinds/land/weather/columns/parcels.ts | changed: shared core laws and constants | boil 0.97 K (1.3 %), others at most 7e-5 relative |
| wild-worlds places.ts | num | src/engine/render/drawn/sheets/merger/sprites-kernel.ts | same | instances within 5 cm; ground under 1 cm |
| wild-worlds places.ts | crust limn tree tethra dyad gold halyard mere runOffAt stairs salina heat ebb nox aloft bow raft | m/life/alien/habitats/places.ts | same | instances within 5 cm; ground under 1 cm |
| wild-worlds record.ts | make rho unfitWild alive tell | m/life/alien/habitats/record.ts | changed: shared constants; no-star worlds read off their lights | 1.8e-4 relative |
| wild-worlds solids.ts | tower f butte skin raise | m/life/alien/habitats/solids.ts | same | 3e-15 |
| wild-worlds stairs.ts | at pools mat fill | m/life/alien/habitats/stairs.ts | same | 4e-15 |
| wild-worlds views.ts | suns stand view | m/life/alien/habitats/views.ts | changed: failures are values, no file paths | eye and aim equal to 1 mm |
| wild-worlds views.ts | pixOf | m/life/alien/living-ground/camera.ts | changed: failures are values, no file paths | eye and aim equal to 1 mm |
| wild-worlds views.ts | orbit | src/ui/place/index.ts | changed: failures are values, no file paths | eye and aim equal to 1 mm |
| alien-lands bake.ts | bake | m/life/alien/island-ecology/bake.ts | same | through the views below |
| alien-lands forest.ts | forest night | m/life/alien/island-ecology/forest.ts | same | through the views below |
| alien-lands hang.ts | dirAt leafy vine root grow sling Hangers | m/life/alien/living-ground/plants/hang.ts | same | through the views below |
| alien-lands herd.ts | fauna resized place herd bags gliders swarm u | m/life/alien/island-ecology/herd.ts | same | through the views below |
| alien-lands islands.ts | height thickest spring drift belt isles H frameOf bedOf jointed body rim top f site edge supply | m/life/alien/island-ecology/islands.ts | same | 2e-14 relative |
| alien-lands isle.ts | eyeOf reach inView flora rockOf hangers springs settle clouds | m/life/alien/island-ecology/isle.ts | same | through the views below |
| alien-lands net.ts | net vert L | m/life/alien/island-ecology/net.ts | same | through the views below |
| alien-lands rope.ts | catenary J0 beat strand | m/life/alien/living-ground/plants/rope.ts | same | through the views below |
| alien-lands sow.ts | homeOf kinds planted light sow tread spores motes | m/life/alien/island-ecology/sow.ts | same | through the views below |
| alien-lands views.ts | num | m/life/alien/island-ecology/worlds.ts | same | through the views below |
| alien-lands views.ts | isle table draftBeasts row sheet-beasts sheet-plants isCap caps calm great kinds2 floor-day floor-night fungus patch surf flightScene cr troupe kinship good fourworlds | m/life/alien/island-ecology/views.ts | same | through the views below |
| alien-lands views.ts | under far dawn near below stand falls | m/life/alien/island-ecology/belt.ts | same | through the views below |
| alien-lands world.ts | boils unfit grows lifts climate shine candela flash nightly | m/life/alien/island-ecology/world.ts | changed: one colour matrix and luma for all | living light 0.3 % |
| alien-lands worlds.ts | num at plan spar sel bunch vesper oneSided tone lyre sail rove pane stout keel umbra | m/life/alien/island-ecology/worlds.ts | same | through the views below |
| alien-lands worlds.ts | u | m/life/alien/island-ecology/herd.ts | same | through the views below |
| niches field.rs | tops solve near mean | m/land/local-ground/niches/src/field.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches field.rs | spot | m/land/local-ground/niches/src/tests.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches kinds.rs | want num parse all id of | m/land/local-ground/niches/src/kinds.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches lands.rs | site clim | m/land/local-ground/niches/src/tests.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches lands.rs | h fill levels view seed ceiling spring at sm joints beds mixed floor inside mid age named | m/land/local-ground/niches/src/lands.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches lands.rs | f | m/land/local-ground/niches.ts | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches lands.rs | all | m/land/local-ground/niches/src/kinds.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches lands.rs | load | m/land/local-ground/rivers/src/planet.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches lands.rs | dir | src/kinds/cosmos/primordial/rust/src/sphere.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches pattern.rs | gather | m/land/local-ground/niches/src/pattern.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches place.rs | known grows read sat place light_figure | m/land/local-ground/niches/src/place.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches rock.rs | id of | m/land/local-ground/niches/src/kinds.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches rock.rs | mix country | m/land/local-ground/niches/src/terrain/rock.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches rock.rs | named | m/land/local-ground/niches/src/lands.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches rule.rs | sat | m/land/local-ground/niches/src/place.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches rule.rs | bell fit fits strength weight weigh limits sea | m/land/local-ground/niches/src/growth/rule.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches rule.rs | grow | m/land/local-ground/niches/src/growth/growth.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches rule.rs | young clump pool coarse | m/land/local-ground/niches/src/growth/patches.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches rule.rs | told | m/land/local-ground/niches/src/door.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches scene.rs | hot | m/land/local-ground/niches/src/scene/springs.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches scene.rs | h01 ring | m/land/local-ground/niches/src/scene/rings.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches scene.rs | keep build built | m/land/local-ground/niches/src/scene.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches scene.rs | stand | m/land/local-ground/niches/src/scene/stand.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches scene.rs | write | src/ui/controls/track.ts | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches scene.rs | tell | m/land/local-ground/rivers/src/door.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches scene.rs | total | src/kinds/cosmos/black-hole/rust/src/light.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches shape.rs | new like xy holds blur | m/land/local-ground/niches/src/terrain/map.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches shape.rs | at | m/land/local-ground/niches/src/lands.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches shape.rs | suns wrap horizon slope | m/land/local-ground/niches/src/terrain/shape.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches shape.rs | flood partial_cmp cmp drain a_add pass lakes | m/land/local-ground/niches/src/terrain/water.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches tests.rs | clim site list ask floor_of show cost_of_a_square spot has oak same_seed_same_place no_jump_as_rain_rises | m/land/local-ground/niches/src/tests.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches tests.rs | known_biomes_in_the_right_climates leading_kinds_are_the_expected_ones totals_are_covers_own each_layer_sums_to_one lime_plants_keep_off_sour_rock rock_alone_changes_the_plants sunny_and_shaded_slopes_differ_and_swap no_line_between_kinds_of_country richness_is_near_the_counts no_life_without_leave | m/land/local-ground/niches/src/tests/biome_tests.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches tests.rs | patterns_keep_the_mean far_is_the_mean_of_near | m/land/local-ground/niches/src/tests/scale_tests.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches tests.rs | small over part corner_pavement_ferns_in_the_cracks corner_serpentine_barren corner_salt_pan_rings corner_hanging_garden corner_sinkhole_wood corner_fog_oasis corner_inselberg_pools | m/land/local-ground/niches/src/tests/rock_tests.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches tests.rs | corner_hot_spring_bands corner_cave_mouth corner_fairy_rings corner_tree_islands corner_bog_pools corner_tufa_garden corner_varnish_and_shaded_lichen corner_snow_beds_and_red_snow corner_lava_to_old_wood corner_plants_on_branches corner_cushions_on_the_ridge corner_gorge_sides | m/land/local-ground/niches/src/tests/habitat_tests.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |
| niches tint.rs | table refl mixc ground cover above grainy | m/land/local-ground/niches/src/tint.rs | same (split into more files) | plants equal in number; height 1e-6 m, colour 1.2e-6, plant words 3e-5 (cave, gorge, pasture) |

## Views, old against new (same seeds)

Form: things found within 5 cm. Colour: the niches colours were compared value by value; for the other views only the laws and pigments were compared, not the materials of each scene, and no picture was drawn.

| view | old things | found in new | trees | note |
|---|---|---|---|---|
| tethra-eye | 12942 | 12938 | - | the other 4 are sheets now kept as records |
| tethra-wide, tethra-dark | 11702, 13012 | counts 11406+292 rocks, 12732+276 rocks | - | counted only; lamps 49 = 49 |
| salina-eye | 3438 | 3433 | - | sheets |
| salina-wide | 3367 | 196 of 200 sampled, or more | - | sampled by test |
| umbra | 39120 | 39027 | 305 = 305, 1e-15 m | 93 not found; cause not traced |
| vesper | 3931 | 3930 | 3740 = 3740, 2e-15 m | against the alien-lands copy |
| floor-night | 19569 | 19562 | 903 = 903 | against the alien-lands copy |
| dawn | 171 | 170 | 40137 = 40137, 1.3 cm | against the alien-lands copy |
| fungus | 10103 | 10102 | - | |
| cave, gorge, pasture | 16942, 10298, 32596 plants | all | - | every level's height and colour within 1.2e-6 |

## What works, and how to ask

```ts
import { strangeLandsOf, strangeLandsFace } from 'src/makers/life/alien/strange-lands/gives';
strangeLandsOf(seed, { imaginedLife: true, hangingIslands: false });   // record, forms with reasons and numbers, needs
shapeOf(world, 'sea-stacks', variant, level);                          // strange-lands/shapes: mesh, or why there is none
```
Face name `strange-lands`. Life and hanging islands are both off unless the recipe asks.

Tests: `tests/unit/makers/life/alien/strange-lands`, `habitats/old-laws.test.ts`, `habitats/old-views.test.ts` (`ALIEN_LONG=1` for all seven views), niches `gorge` and `pasture`.

## Twenty seeded worlds

Every fifth seed has the optional hanging-islands rule on. All have imagined life on.

| seed | star K | g m/s2 | air bar | warmth C | wet | liquid | rock | moon of a giant | optional rule | grew |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 3962 | 7.1 | 3.3 | 33 | 0.6 | water | limestone | moon, ringed | - | sea-stacks, terraces, fungus-wood, glow, herds, flyers, sky-giant |
| 2 | 6160 | 15 | 2.1 | 16 | 0.42 | water | basalt | moon | - | terraces, herds, flyers, sky-giant |
| 3 | 6588 | 13 | 3.3 | 31 | 0.42 | water | sandstone | moon, ringed | - | terraces, herds, flyers, sky-giant |
| 4 | 3532 | 13 | 7.9 | 92 | 0.39 | water | limestone | - | - | terraces, herds, flyers |
| 5 | 3370 | 10 | 1.2 | 3.4 | 0.57 | water | basalt | - | isles | sea-stacks, terraces, fungus-wood, glow, herds, flyers |
| 6 | 4977 | 11 | 0.5 | 7.6 | 0.45 | water | sandstone | moon, ringed | - | sea-stacks, terraces, herds, flyers, sky-giant |
| 7 | 5687 | 13 | 2.6 | 80 | 0.31 | water | sandstone | - | - | terraces, herds, flyers |
| 8 | 4508 | 12 | 3.3 | 35 | 0.62 | water | limestone | - | - | sea-stacks, terraces, fungus-wood, glow, herds, flyers |
| 9 | 3640 | 13 | 0.85 | -25 | 0 | none | gypsum | moon | - | sky-giant |
| 10 | 4642 | 13 | 1.6 | 88 | 0.91 | water | sandstone | - | isles | sea-stacks, terraces, fungus-wood, glow, herds, flyers |
| 11 | 3371 | 15 | 1.8 | 82 | 0.7 | water | limestone | - | - | sea-stacks, terraces, fungus-wood, glow, herds, flyers |
| 12 | 4562 | 6 | 1.2 | 29 | 0.52 | water | limestone | - | - | sea-stacks, terraces, herds, flyers |
| 13 | 4444 | 9.8 | 3 | 30 | 0.48 | water | limestone | - | - | sea-stacks, herds, flyers |
| 14 | 3102 | 11 | 0.69 | 9.4 | 0.8 | water | sandstone | - | - | sea-stacks, fungus-wood, glow, herds, flyers |
| 15 | 6602 | 7.6 | 1.1 | 21 | 0.8 | water | limestone | moon | isles | sea-stacks, terraces, hanging-isles, fungus-wood, glow, buttress-forest, herds, flyers, sky-giant |
| 16 | 4095 | 14 | 1.2 | -50 | 0.48 | ammonia | water ice | moon | - | sea-stacks, herds, flyers, sky-giant |
| 17 | 5434 | 9.3 | 1.5 | -8.6 | 0 | none | limestone | moon, ringed | - | sky-giant |
| 18 | 4882 | 6 | 0.29 | -8 | 0 | none | limestone | - | - | nothing strange |
| 19 | 4400 | 12 | 0.84 | 24 | 0.59 | water | sandstone | - | - | sea-stacks, terraces, fungus-wood, glow, herds, flyers |
| 20 | 6417 | 12 | 0.5 | -17 | 0 | none | basalt | - | isles | nothing strange |

- **seed 1**: sea-stacks (waves of the water sea cut limestone along its joints and leave towers, notched at the water; heightM 280, radiusM 112, limitM 6271). terraces (springs at 79 C bring dissolved lime to the air; sizeM 6.7, hotC 79, coolAt40M 75). fungus-wood (in damp dim country the dead fall faster than they rot, and fungi stand on them as a wood; trunkM 1.9, tallestM 141). glow (nights or shade are long, so calling with light pays; mist 0.6). herds (growth on the ground feeds grazers, and grazers in the open stand together; sizeM 1.3, massKg 174). flyers (the air bears a wing at the speed these bodies glide; sizeM 3.7, massKg 1275, glideMs 11). sky-giant (a moon of a giant keeps one face to it, so the giant never moves in the sky; widthDeg 6.1, eclipseH 4, ringWidthDeg 17).
- **seed 2**: terraces (springs at 86 C bring dissolved silica to the air; sizeM 3.2, hotC 86, coolAt40M 79). herds (growth on the ground feeds grazers, and grazers in the open stand together; sizeM 5.1, massKg 2390). flyers (the air bears a wing at the speed these bodies glide; sizeM 0.42, massKg 2.6, glideMs 6.8). sky-giant (a moon of a giant keeps one face to it, so the giant never moves in the sky; widthDeg 7.3, eclipseH 2.9, ringWidthDeg 0).
- **seed 3**: terraces (springs at 101 C bring dissolved silica to the air; sizeM 8.4, hotC 101, coolAt40M 94). herds (growth on the ground feeds grazers, and grazers in the open stand together; sizeM 0.81, massKg 14). flyers (the air bears a wing at the speed these bodies glide; sizeM 0.44, massKg 2.2, glideMs 5). sky-giant (a moon of a giant keeps one face to it, so the giant never moves in the sky; widthDeg 5.7, eclipseH 2.8, ringWidthDeg 21).
- **seed 4**: terraces (springs at 162 C bring dissolved lime to the air; sizeM 4.7, hotC 162, coolAt40M 154). herds (growth on the ground feeds grazers, and grazers in the open stand together; sizeM 2.6, massKg 2302). flyers (the air bears a wing at the speed these bodies glide; sizeM 0.43, massKg 2.1, glideMs 3.4).
- **seed 5**: sea-stacks (waves of the water sea cut basalt along its joints and leave towers, notched at the water; heightM 179, radiusM 91, limitM 20200). terraces (springs at 43 C bring dissolved silica to the air; sizeM 6.1, hotC 43, coolAt40M 39). fungus-wood (in damp dim country the dead fall faster than they rot, and fungi stand on them as a wood; trunkM 2.8, tallestM 163). glow (nights or shade are long, so calling with light pays; mist 0.57). herds (growth on the ground feeds grazers, and grazers in the open stand together; sizeM 2, massKg 180). flyers (the air bears a wing at the speed these bodies glide; sizeM 0.57, massKg 11, glideMs 8.5).
- **seed 6**: sea-stacks (waves of the water sea cut sandstone along its joints and leave towers, notched at the water; heightM 112, radiusM 54, limitM 37607). terraces (springs at 47 C bring dissolved silica to the air; sizeM 9.4, hotC 47, coolAt40M 43). herds (growth on the ground feeds grazers, and grazers in the open stand together; sizeM 0.5, massKg 8.7). flyers (the air bears a wing at the speed these bodies glide; sizeM 1.3, massKg 147, glideMs 24). sky-giant (a moon of a giant keeps one face to it, so the giant never moves in the sky; widthDeg 7.3, eclipseH 3, ringWidthDeg 23).
- **seed 7**: terraces (springs at 129 C bring dissolved silica to the air; sizeM 4.7, hotC 129, coolAt40M 124). herds (growth on the ground feeds grazers, and grazers in the open stand together; sizeM 0.56, massKg 13). flyers (the air bears a wing at the speed these bodies glide; sizeM 4.3, massKg 5877, glideMs 21).
- **seed 8**: sea-stacks (waves of the water sea cut limestone along its joints and leave towers, notched at the water; heightM 139, radiusM 55, limitM 3593). terraces (springs at 105 C bring dissolved lime to the air; sizeM 3.1, hotC 105, coolAt40M 98). fungus-wood (in damp dim country the dead fall faster than they rot, and fungi stand on them as a wood; trunkM 1.3, tallestM 91). glow (nights or shade are long, so calling with light pays; mist 0.62). herds (growth on the ground feeds grazers, and grazers in the open stand together; sizeM 2.7, massKg 2641). flyers (the air bears a wing at the speed these bodies glide; sizeM 0.78, massKg 47, glideMs 7.8).
- **seed 9**: sky-giant (a moon of a giant keeps one face to it, so the giant never moves in the sky; widthDeg 14, eclipseH 3.9, ringWidthDeg 0).
- **seed 10**: sea-stacks (waves of the water sea cut sandstone along its joints and leave towers, notched at the water; heightM 202, radiusM 65, limitM 32253). terraces (springs at 113 C bring dissolved silica to the air; sizeM 10, hotC 113, coolAt40M 111). fungus-wood (in damp dim country the dead fall faster than they rot, and fungi stand on them as a wood; trunkM 1.6, tallestM 102). glow (nights or shade are long, so calling with light pays; mist 0.91). herds (growth on the ground feeds grazers, and grazers in the open stand together; sizeM 1.9, massKg 753). flyers (the air bears a wing at the speed these bodies glide; sizeM 0.54, massKg 17, glideMs 11).
- **seed 11**: sea-stacks (waves of the water sea cut limestone along its joints and leave towers, notched at the water; heightM 88, radiusM 50, limitM 3038). terraces (springs at 118 C bring dissolved lime to the air; sizeM 8.5, hotC 118, coolAt40M 114). fungus-wood (in damp dim country the dead fall faster than they rot, and fungi stand on them as a wood; trunkM 2.8, tallestM 144). glow (nights or shade are long, so calling with light pays; mist 0.7). herds (growth on the ground feeds grazers, and grazers in the open stand together; sizeM 2.7, massKg 5431). flyers (the air bears a wing at the speed these bodies glide; sizeM 0.52, massKg 16, glideMs 11).
- **seed 12**: sea-stacks (waves of the water sea cut limestone along its joints and leave towers, notched at the water; heightM 191, radiusM 67, limitM 7408). terraces (springs at 74 C bring dissolved lime to the air; sizeM 6.9, hotC 74, coolAt40M 69). herds (growth on the ground feeds grazers, and grazers in the open stand together; sizeM 0.63, massKg 28). flyers (the air bears a wing at the speed these bodies glide; sizeM 0.66, massKg 31, glideMs 9.8).
- **seed 13**: sea-stacks (waves of the water sea cut limestone along its joints and leave towers, notched at the water; heightM 240, radiusM 93, limitM 4520). herds (growth on the ground feeds grazers, and grazers in the open stand together; sizeM 3.1, massKg 6127). flyers (the air bears a wing at the speed these bodies glide; sizeM 0.77, massKg 34, glideMs 7.1).
- **seed 14**: sea-stacks (waves of the water sea cut sandstone along its joints and leave towers, notched at the water; heightM 213, radiusM 78, limitM 39338). fungus-wood (in damp dim country the dead fall faster than they rot, and fungi stand on them as a wood; trunkM 2.1, tallestM 133). glow (nights or shade are long, so calling with light pays; mist 0.8). herds (growth on the ground feeds grazers, and grazers in the open stand together; sizeM 1.2, massKg 108). flyers (the air bears a wing at the speed these bodies glide; sizeM 0.75, massKg 20, glideMs 15).
- **seed 15**: sea-stacks (waves of the water sea cut limestone along its joints and leave towers, notched at the water; heightM 197, radiusM 116, limitM 5793). terraces (springs at 78 C bring dissolved lime to the air; sizeM 3.8, hotC 78, coolAt40M 72). hanging-isles (the recipe adds a lifting ore, which no known law gives; thickestM 628, heightM 408). fungus-wood (in damp dim country the dead fall faster than they rot, and fungi stand on them as a wood; trunkM 2.7, tallestM 174). glow (nights or shade are long, so calling with light pays; mist 0.8). buttress-forest (rain washes food from deep soil, so roots spread shallow and trunks brace on flanks; trunkM 1.9, tallestM 135). herds (growth on the ground feeds grazers, and grazers in the open stand together; sizeM 1.4, massKg 96). flyers (the air bears a wing at the speed these bodies glide; sizeM 4.7, massKg 23706, glideMs 32). sky-giant (a moon of a giant keeps one face to it, so the giant never moves in the sky; widthDeg 11, eclipseH 3.4, ringWidthDeg 0).
- **seed 16**: sea-stacks (waves of the ammonia sea cut water ice along its joints and leave towers, notched at the water; heightM 154, radiusM 67, limitM 725). herds (growth on the ground feeds grazers, and grazers in the open stand together; sizeM 5.6, massKg 6618). flyers (the air bears a wing at the speed these bodies glide; sizeM 4.5, massKg 1042, glideMs 22). sky-giant (a moon of a giant keeps one face to it, so the giant never moves in the sky; widthDeg 6, eclipseH 3.6, ringWidthDeg 0).
- **seed 17**: sky-giant (a moon of a giant keeps one face to it, so the giant never moves in the sky; widthDeg 7.3, eclipseH 3, ringWidthDeg 23).
- **seed 18**: no standing sea to cut a coast; no water to carry rock in solution; nothing holds rock in the air by the laws; an optional rule of the recipe, off unless asked for.
- **seed 19**: sea-stacks (waves of the water sea cut sandstone along its joints and leave towers, notched at the water; heightM 127, radiusM 48, limitM 35360). terraces (springs at 50 C bring dissolved silica to the air; sizeM 5.2, hotC 50, coolAt40M 47). fungus-wood (in damp dim country the dead fall faster than they rot, and fungi stand on them as a wood; trunkM 1.2, tallestM 86). glow (nights or shade are long, so calling with light pays; mist 0.59). herds (growth on the ground feeds grazers, and grazers in the open stand together; sizeM 5.7, massKg 2979). flyers (the air bears a wing at the speed these bodies glide; sizeM 0.53, massKg 18, glideMs 12).
- **seed 20**: no standing sea to cut a coast; no water to carry rock in solution; the lifting ore of this recipe is too weak to raise rock clear of the ground at this gravity.


## What is left

- Nothing on the live page asks the `strange-lands` face yet: no giver is registered and nothing draws its meshes. The older named places reach the page as before.
- The draws of the record (ranges of star, air, rock, heat) are estimates, marked so in `record.ts`. Warmth is equilibrium plus a drawn greenhouse, not solved from the air.
- Thresholds for where a form is met are estimates, marked in `forms.ts`.
- The beast laws carried from the old code let very heavy flyers through (seed 15: 24 t). Not changed, since changing it would move the old pictures.
- The named worlds are still a table in `habitats/record.ts` and their places in `habitats/places.ts`; the search page uses them by name.
- Sinter meshes: flutes and overhangs. Arches as their own law.
- `herds` and `flyers` give one body per variant at rest; no gait or flight.

## Needs

- things-drawn: draw the meshes of `shapeOf` by level, and register the face.
- water, air, light: the sea under stacks, pool water, mist lit by lamps, the air of each record.
- a giant and its ring in the sky from width and ring width.

## Look at

- `strange-lands/record.ts`: whether the drawn ranges give the worlds you want (about one in three is dry).
- The new folder `makers/life/alien/strange-lands` and `core/physics/dynamics/span.ts`: added without asking, since nobody was there to ask.
- `tools/checks/dead/dead.json` lost two entries that are now used.
- A real graphics chip: none here, so nothing was looked at.

## Checks

- `tsc --noEmit`: 3 errors, all in files this branch does not touch (`src/app/main.ts`, two tests of farmland and minds).
- `npm run rules`: 27 new breaches, the same 27 as on pr/bones-2.
- `npm run validate:wgsl`: 297 files, 0 errors. `npm run promises`: 0.
- `tests/unit/dead.test.ts`: one failure, in `engine/simulate/settlements/life-history.ts`, not touched.
- `npm run test:unit` as a whole was not run. The alien life, records and floating-isle tests: 693 passed, 300 skipped by their own flag; the run ends with vitest timeouts of its own progress call (`onTaskUpdate`) on long tests, no test failing.

## Gone

- The test `w.name === 'nox' || w.name === 'aloft'` in `habitats/record.ts`.
