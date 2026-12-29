# Benchmark and profiler

One instrument, `src/app/measure/` (in the page) and `tools/measure/bench.mjs` (the command). It answers two questions: is the engine fast enough or slower than before (benchmark), and where does the time go (profiler). Goal: 60 frames a second at 3024 x 1890 inside a galaxy, outside it and with several galaxies, moving as sharp as still.

## Old tools

| Tool | Does | Right | Misled | Becomes |
|---|---|---|---|---|
| `src/app/bench/*`, `src/ui/benchmark.ts` | 10 scenes x 4 cameras in the app, JSON | Device loss, resume, memory limits, schema check, its own cost | Poses follow the clock, so a slow build draws other frames than a fast one; vsync hides room; no pictures; two builds never interleaved | Folded in, deleted. Resume on a phone is not carried over yet |
| `perf-monitor.ts` | Rolling numbers for the panel | Cheap | fps from a mean; "dropped" counts 16.71 ms | Replaced by the live view |
| `renderer.ts` stamps, `decodeGpuTimestamps`, `benchmarkCameraSequence` | 31 fixed slots; frames sent without vsync | Span beside passes; at most two in flight | Every new pass needs a slot by hand; page, region and tree builds have none; overlap patched pass by pass; reads zero as "free" | Deleted when H6 splits the renderer |
| `engine/gpu/submit-budget.ts` | Cuts long marches by completion times | Says it is an upper bound | - | Kept: it is control, not measurement |
| `engine/gpu/memory-tracker.ts` | Live and peak bytes | Sizes formats and mips | No owners | Kept; owners come from here |
| `tools/perf/run, gate, budgets` | Headless run, repeats, budgets | Budgets and noise bands as data; hashes | Two builds hours apart; gates on p95 of a few runs | Folded in, deleted |
| `tools/perf/observe` | 60 orbit frames | Counts coalesced ticks | Its 54.5 fps "did not reproduce on the baseline" (own note) | Deleted |
| `tools/perf/diagnose, film, *-edits, star-update` | One question each | Work includes completion | Own statistics each | Edits are a move here; the rest deleted |
| `tools/film-bench`, `tools/film/bench` | Film colour charts | - | The name: hardly timing | Kept, to be renamed "charts" |
| `closure-cache/bench, parts, rows, frametime` | Passes alone, mirrored order | Order mirrored; low, median, high; clip error against stills | Pass alone is not its share of a frame | Deleted with that lane; its flicker and jump measures are taken over |
| `universe/reference, compare.py` | Reference pictures | One curve from the reference; detail ratio | - | Kept; its measures are repeated in `picture.ts` |
| `tools/gpu-safe` | Paces work on a shared chip | Stops a job before the chip hangs | Its times are of pieces, one at a time | Kept: every chip run goes through it |

## Measures

- **Frames follow an index.** A run draws poses 0..n in order, however long each takes. Two ways to drive them. *Free*: the next frame is sent when at most one is in flight; the cost of a frame is the time from one completion to the next. This shows room under vsync. *Display*: one frame a display callback; shows what is presented. Two in flight hide delay, so the time from setting the pose to the completion of its frame is a row of its own.
- **Shown as** median, 95th, 99th, worst, longest stall, frames that miss at 60 and 120 Hz. No averages.
- **Speed with error.** The same frames are drawn again under a stopped clock, kept, and compared with settled ones of the same poses: share of pixels off by more than 2 of 255 levels, 99th percentile, an error weighted as an eye would (by size on the screen and by how busy the picture is there), detail left (1 = as sharp), flicker (change of the error between frames), ghosting (share of the previous frame left in this one). A row always holds both. The 2 levels are a guide, not a gate: the pictures are kept and a person decides on look.
- **Two versions** run A B B A or B A A B, drawn by lot, on the same frame indices. Each group of four gives one number: the median over frames of log(B/A). The interval is Student's over groups, not frames. If it contains zero, or lies within 0.5 %, the verdict is "cannot tell", with the largest difference that is still possible.
- **Profiler.** The device is wrapped from outside, so every pass is stamped without slots. The timeline keeps raw begin and end; a frame's GPU time is the union of its passes; gaps and overlap are lines of their own. A pass belongs to a module by its pipeline (module label / entry point; a kind's id in front once kinds exist).
- **What a module costs** is measured by turning it off, or dropping its dispatches, in A B B A. Pass times do not add up. Three sizes separate cost per pixel from fixed cost.

## What can be trusted when

| Number | Clean chip | Shared chip | Paced by the guard | Software adapter |
|---|---|---|---|---|
| Frame times, tails, misses | yes | no | do not exist | no |
| A against B | yes | yes, if the interval says so; medians only | no | tests the method only |
| GPU pass times | overlap; union yes | no: others' work lies between stamps | upper bound of a piece | no |
| Processor time | yes, if the load is low | same | no | no |
| Counters, bytes, memory, pictures | yes | yes | yes | yes |

**Order on the chip**, checked by `chip.ts` before each stage: paced at a quarter of the size, at half, at full; ten whole frames; a look; the run. Whole frames need consent for that very run, a paced full-size frame under 250 ms with no piece over 100 ms, and stop at 400 ms. While others use the chip only A against B runs, in blocks of at most 60 frames with rests.

**Budgets** belong to one machine by name ("Apple M3 Pro"). Another machine has none until it has been measured.

**Shared chip.** An empty probe (small fixed work, sent alone) runs before, between and after blocks. Its spread, its best time against the best known on this machine, and where it exists the system's own use counter, read before our work starts, make a run *clean*, *contended* or *unknown*. Contended and clean runs are never compared.

## Facts this rests on

- Stamps are optional, "implementation-defined", may run backwards, and are coarsened ([WebGPU, timestamp query](https://gpuweb.github.io/gpuweb/#timestamp)). Chrome rounds to 100 µs unless developer features are on ([Chrome](https://developer.chrome.com/docs/web-platform/webgpu/developer-features)). The step is detected in each run and stored; Safari is not verified, so it is detected too.
- `onSubmittedWorkDone` resolves when all work submitted so far is finished (same specification): waiting and delivery included.
- Apple GPUs overlap vertex, fragment and compute work; running passes one by one "doesn't represent runtime performance", and performance depends on a state set by heat and system settings ([Apple](https://developer.apple.com/documentation/xcode/optimizing-gpu-performance)). A later pass's vertex stage may start during an earlier one's fragments ([Apple](https://developer.apple.com/documentation/metal/tailor-your-apps-for-apple-gpus-and-tile-based-deferred-rendering)). A page cannot fix the clock rate, hence interleaving.
- Chrome gives hidden pages no display callbacks and treats covered windows as hidden unless told not to ([Chrome](https://developer.chrome.com/blog/background_tabs), [flags](https://github.com/GoogleChrome/chrome-launcher/blob/main/docs/chrome-flags-for-tools.md)). A run that was hidden is void.

## Use

```
node tools/measure/bench.mjs run --scenes inside,edge --moves fast,travel --pictures       frames, error, budget
node tools/measure/bench.mjs run --scenes inside --moves fast --profile --heat              where the time goes
node tools/measure/bench.mjs compare --scenes inside --moves fast --b root=OTHER  two builds; also set=JSON, off=dust, drop=telescope
node tools/measure/bench.mjs report RESULT.json                                             the report once more
```

`LAB` names the folder for results and for the best probe of each machine. **Every browser**, on the chip too, starts through `tools/soft-browser.mjs`: Playwright's plain headless build. On the chip each stage has an outer limit (5 minutes, the run 10; `--limit` shortens it). Software runs have the chip refused by macOS and a real adapter in the log ending the run. The installed Chrome is not used: on 24 December 2026 it opened the real chip by itself three minutes after a start with `--disable-gpu`, through its on-device AI library.

Without `--chip` the processor draws: a test of the instrument and of pictures, never of speed. The real engine has not been measured yet, in software or on a chip: in software it was ready after 143 s and had not settled its first scene 368 s later, at 128 x 80, when the time ran out. Everything above is shown on the stand-in and on made-up devices. `--rehearse` takes the order and the guard of a chip run through the processor. In the engine, `?measure=live` shows a line of numbers with a button that saves 120 frames.

`--subject toy` measures a stand-in with planted faults (a march of known steps, a trail of known strength, a page every tenth frame): what is planted must come out.

## Files

`src/app/measure/`: `stats`, `compare`, `contention`, `schema`, `scenes`, `subject` (what is measured; nothing else knows the engine), `runner`, `picture`, `offscreen` (a browser without a chip cannot show a canvas), `tap` (device wrapper), `timeline`, `modules` (names to modules), `heat`, `live`. `tools/measure/`: `bench.mjs`, `report.mjs`, `heat-hook.mjs` (a build that counts steps for each ray; never timed), `budgets.json`. Tests in `tests/unit/measure/`.

## Hooks

One small commit each, "Hook 1" to "Hook 5" on `exp/bench-2`; the instrument works without them.

1. `app/boot.ts`: loads `measure/live` when the address asks for it.
2. Dropped: the session now takes `frameSeconds`, and the runs hand in 1/60 s.
3. `submit-budget.ts`: passes keep their names after a submission is cut.
4. Labels on the shader modules that had none.
5. `VtStats` counts march steps.

## Going

After the new instrument has given one known result of the old: `src/app/bench/*`, `src/ui/benchmark.ts` with its button, `src/engine/perf-monitor.ts`, `tests/benchmark.spec.ts`, `tests/unit/{bench-*,perf-gate}.test.ts`, `tools/perf/*`, `tools/closure-cache/{bench,parts,rows,frametime}.js`, `perf*` in `package.json`. With H6: the stamps in `renderer.ts` and `benchmarkCameraSequence`.
