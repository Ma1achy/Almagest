# Planet passes: checks and timing

Design, results and faults: `photoreal/docs/objects/planet-speed.md`. The shaders are in `src/shaders/photometric/planet/`, the host in `src/photometric/planet/`. Nothing here ships.

**Timing on a real graphics card, one command** (after the maps exist, about 6 minutes on four cores the first time):

```sh
cd photoreal && npm ci
T=tools/objects/planet-speed; $T/prepare.sh work && MORE="--draw 0" $T/refs.sh work   # maps, once
node $T/timing.mjs work                                                                  # then open the address it prints
```
It draws every view at 3024 pixels wide while turning and shows milliseconds by pass. Add `?set=cheap`, `?views=plane,globe`. Numbers are saved in `work/timing.json`.

| File | What |
|---|---|
| `views.json` | cameras, pages of the CPU reference and ours |
| `prepare.sh`, `patch.sh`, `export.rs` | the clouds job's program from its own branch, with our page export |
| `refs.sh` | CPU reference pictures (minutes each) and our pages |
| `shot.mjs`, `page.ts` | draws a view with the real shaders in the software driver; `--ground SURF` adds streamed land |
| `compare.py`, `try.sh`, `try-all.sh`, `finals.sh`, `motion.sh` | our picture beside the reference; quarter-size, full-size and moving checks |
| `solid.mjs`, `solid-page.ts`, `baker.ts`, `solid-compare.py` | ground of planet-surfaces and planet-land, pages baked on request |
| `sea.mjs`, `sea-page.ts`, `sea-plan.ts`, `sea-compare.py` | seas of planet-ocean |
| `lava.mjs` | lava crust, value by value |
| `timing.mjs`, `timing.html`, `timing.ts` | the timing page |

`SURF` and `SRC` are folders of the other jobs, taken from their branches with `git archive`. Unit tests: `npx vitest run tests/unit/planet-speed.test.ts`.
