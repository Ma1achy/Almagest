# Joins mended

Start: `pr/bones-2` at `10465e9c8`. Where a law moved a number, the join that moved it was found by running the same test at `ab4a32f9d`, `8f5f4df96`, `1968df2bc` and `10465e9c8`.

| File | Cause | What was mended | State |
|---|---|---|---|
| `ui/agent/every-verb` | Ten new verbs had no effect check. The examples of `air-ray` (a place of seed 11), `rounds`, `things`, `poses`, `glow`, `small`, `minerals`, `landforms` did not hold in the opening universe. | Ten effect checks, each with true and spoiled answers; `goods` and `dwellers` are checked on a real people. Examples now name a place that answers. | green |
| `kinds/land/weather/brick` | Cloud parcels grow by default since `10465e9c8`; the fixture had no moment. | The fixture has its moment and asks for the ungrown layers whose sums it checks. | green |
| `observe/weather-planner` | The iris is now a surface of the lens record: ten of glass and the stop. | 11 surfaces. | green |
| `session/waters/landfall` | The climate solver of `10465e9c8`: reflectance of the sea computed (Fresnel, waves, water column), and heat stored by the soil taken out of evaporation. With the old solver alone put back into today's tree, all three cases are green. The new laws have tests of their own (`climate/ocean`, `ground-heat`, `evaporation`), green. | New numbers. | green |
| `living/ground/crust`, `living/ground/descent` | The same climate, proved the same way. The river runs wider, so the dry bank lies five cells further. | New hash; new bank cell. | green |
| `session/deep-field/cut` | Plates need liquid water at the surface, now judged by IAPWS R14 (`pureWaterCanBeLiquid`). A2 of seed 11 has 269 K at 6 bar: ice. | A system that has a moving lid, a still one and none; a test of the frozen case. | green |
| `makers/land/climate/generated` | A2 of seed 33 receives 2209 W/m². Its greenhouse already stands at zero and it still gains 21 W/m² more than it loses. The sea's new reflectance moved it from 1.45 K to 1.71 K off its record. More years do not help (2.02 K). | Nothing: the record of this world is too cold for its light. The mend belongs to the maker of the record (`universe/systems`), not to the limit. | **red** |
| `ui/commands/verbs` | The doctor's answer outgrew 8 KB as systems joined, and its checks were cut from it. | A line and a state for each part always stay; the whole goes to the file. | green |
| `ui/commands/settling` | None found. | Nothing. | green here |
| `twin/picture` | A door may write the bare address of its place as view state; the reader took only JSON. | A bare address is a sound state without a sight. | green |
| `ui/commands/parts/examples` | Fourteen verbs need peoples or imagined life, which are off at first, and wait on "dated tool-using lineages in the life web". `lens-ray` and `microlens` wait on their givers too. | The cards say what they need. A group of its own opens with both on, and a list names each verb that waits and the fault it must give. Examples at a world have a group of their own, since `tools` had outgrown ten minutes. | see below |
| `ui/commands/page` | Red since `8f5f4df96`. Stars are drawn as starlight, not marks. Opening a star and walking wait on workers. Three faults of the page itself were behind it. | The test counts starlight and turns the page while it waits. Dwarf planets answer as worlds: the planet face had refused them, so nobody could walk there. The ground is opened once for all strides of a moment, not anew for each. | **red** at one claim, see below |
| `camera/senses/index`, `addressed` | Sound carries in thin gas since `10465e9c8` (its own test: 49 Pa). The cut at 50 Pa is gone, so 1 Pa is no longer empty. The fixture gave no planet face. | Empty is 0 Pa. At 1 Pa high notes die within a metre and loss goes as one over pressure. The fixture gives the planet. | green |
| `names/place/index` | Fields that left the settings broke up the matches of the link's dictionary. | A link leaves out the distance that its redshift already tells. 507 bytes. | green |
| `moves/layout` | 45 names and 62 crowded folders came with the joins. | 25 test files renamed or grouped by the mover, in a commit of its own. 84 entries stay. | **red**, see below |
| `particles/rain` | The law of particles now imports `thermal.wgsl`, and the test did not resolve it. | The test composes the whole shader. | green |
| `cosmos/jet/system` | It runs the rules of the whole repository. They parsed every file twice, and compiled a file pattern again for every path. | One parse for all rules; paths are first told apart by their beginning. | green |
| `kinds/land/weather/landfall` | Time goes into contact: cloud particles sweep the ground, and each sweep excavates cave mouths. | Nothing in the law. | green here, close to its limit |
| `app/imports`, `npm run rules` | The water pass is a picture host (`water`), opened late through its plug by the same door as the clouds. The checker's list of homes did not name it. `register.ts` was flagged because a plug loaded the shared faces file as its own. | `waters` is listed, and a test holds it to that door. The plug has a doctor file. | imports green, rules **red**, see below |
| `core/physics/repeats`, `constants` | Three laws written twice; the Rust constant had moved into `thermal.wgsl`, in SI. | The march uses the shared `erf`, solar luminosity and parsec; life aloft uses `exitanceWm2`; the test reads the constant where it stands. | green |
| `search/field/checks` | No seam. An eddy's life was cut from the local wind, so its window of time slid from place to place, more with every year of the clock: after ten years a millionth of a metre a second changed a gust by half a metre a second. | Lives stand on a ladder of doublings of wind speed, mixed so that variance is kept. New test `weather/gust-life`. | green |
| `points/stellar/cluster-members` | Clusters became records of the galaxy with `1968df2bc`. | Conservation is guarded on the records. | green |
| `run/jobs/dear-work` | No `keep`, and the key left out the settings of the universe. `regions` had the same key and was already kept, so it could give the answer of another universe. | `galaxy-matter-1`; both keys hold the whole question; a refusal inside an answer is not kept. New test `volume/scene/jobs`. | green |
| `npm run promises` | One process held the types of 4298 files. | Parts of 4 MB, each in its own process, over one program of `src`. The parent fails if a file was not read exactly once. 91 s, 3.2 GB at most in one process. A planted fault was caught. | green |

## Red, and why

- **`climate/generated`**: above.
- **`ui/commands/page`**: the test lays only the coarsest pages of ground. Feet now stand on the real ground, which is 128 m higher at that spot, so the first stride lifts the walker by 127 m where the test allows 60. It needs fine pages under the feet, or a level place.
- **`examples/world`**: `walk` does not reach the ground within 60 s on the dwarf planet ABd5. See the end of this file.
- **`moves/layout`**: 84 entries, 61 of them folders of more than twelve files. AGENTS.md wants moves to join alone, with nothing else changing those files, and others are changing many of them now. The list of known faults was not filled in.
- **`npm run rules`**: no new places. Two counts of slop are too high, all in files held by others: 34 repeats against 18 (mostly `engine/render/picture/pack.ts`, `picture/screen.gpu.ts`, `volume/march/tiles.ts`) and one comment at `volume/march/light.wgsl:173`.
- **`galaxy/wiring`**: two ring cases (seeds 1300 and 1301) are red. This is a galaxy test, held by another worker.

## Seen on the way

- With a running clock every stride still opens the contact face anew: 0.6 s for a stride of 1/120 s on a dwarf planet. Walking cannot keep pace until ground, things and crust answer a later moment from what they hold.
- `src/engine/render/particles/chip.wgsl` is used by its test alone.
- `good-views offers` took 146 s on the twin.
- The effect check of `settlements` asks for `sites`; its example now asks that too.
