# Benchmark and profiler

The viewer has a built-in benchmark. It renders a fixed set of scenes, scripted
flights and optics modes with per-pass GPU timing, then offers the results as a
JSON file. Nothing is uploaded: the file is a local download.

## Running it

- Open **Tools** in the settings panel. The Performance panel has a **Run benchmark…** button.
- Or open the page with `?benchmark=1` (dialog opens at start) or `?benchmark=<suite>`
  (dialog opens with that suite selected, e.g. `?benchmark=short`).
- Pick a suite. The dialog shows the run count and an estimated duration at 60 fps.
- Press **Start**. The GUI hides and a progress bar shows the run, the stage and the
  time left. **Cancel** or `Esc` stops it; the user's scene, camera, instrument and
  canvas size are restored either way.
- At the end a short summary appears with **Download JSON**.

Keep the window in front. A hidden page throttles its display callbacks; the report
then says `interrupted: true`.

## What runs

`photoreal/src/bench/scenarios.ts` is the single, versioned list
(`SCENARIO_SET_VERSION`). Flights are those of `photoreal/tests/motion-paths.ts`:
a scripted flight (180 poses, 600 for `sun`), a stationary hold (120) and a short
forward and reverse (60), at 60 poses per second. Poses are chosen by elapsed time,
so a slow device skips poses (counted) rather than running for longer.

| scene | group | |
| --- | --- | --- |
| sun, arm, disc | inside | Milky Way, observer in the disc |
| close, edge, i60, face | outside | Milky Way, orbit views |
| antennae | multi | `antennae_merger` |
| minor | multi | `rosse_merger_minor` |
| triple | multi | spiral as three rigid placements |

Optics: `survey` (the scenario's default camera), `hst` (Hubble ACS), `film` (Canon
AE-1 · CineStill 800T, with halation and grain; manual exposure), `eye` (human eye).
Detector noise is frozen in every run.

Canvas: `native` (CSS size × devicePixelRatio) and `dpr1` (CSS size). The app itself
draws at CSS pixels, so `dpr1` is what users see and `native` is the cost of full
resolution. On a DPR 1 display `native` is skipped as a duplicate.

Suites: `standard` (every scene in `survey` at both sizes, plus `hst`, `film` and
`eye` on `sun`, `i60` and `antennae`: 38 runs), `full` (every combination: 80 runs)
and `short` (two shortened runs, for the test suite).

## Profiling gate

Timestamp queries (resolve, copy and map per frame) run only while something reads
them (cache audit #15): the Performance panel is on screen, the benchmark runs, the
page has `?profile=1`, the headless entry is in use, or `recordScriptedRafSequence`
runs. The device still requests `timestamp-query`, so switching needs no new device.
Rendering is otherwise identical. The report measures the cost of profiling itself
(`profilingOverhead`).

## Report schema, version 2

`schema: "rosse.benchmark"`, `schemaVersion: 2`. Types and the validator are in
`photoreal/src/bench/schema.ts` (`validateReport`). The format is platform-neutral: a
native (wgpu) build fills the same fields with `build.platform: "native"`. Times are
milliseconds, sizes device pixels, memory bytes. A value a platform cannot measure is
`null`. Adding an optional field does not change the version; renaming, removing or
changing the meaning of a field does.

`Dist` is `{n, mean, p50, p95, p99, max}` with linearly interpolated percentiles;
`n = 0` means no samples (all zeros).

| field | meaning |
| --- | --- |
| `scenarioSetVersion`, `suite` | which scenario set and suite ran |
| `createdAt`, `durationMs` | ISO start time, wall time of the whole benchmark |
| `completed`, `cancelled`, `interrupted` | all runs finished; the user cancelled; the page was hidden during runs |
| `build` | `{app, version, commit, dirty, mode, platform}` |
| `device.adapter` | `{vendor, architecture, device, description, isFallbackAdapter}` as the adapter exposes them |
| `device.adapterFeatures`, `deviceFeatures`, `limits` | adapter features, the features the device was created with, adapter limits |
| `device.shaderF16`, `subgroups`, `timestampQuery` | availability on the adapter (`timestampQuery`: on the device) |
| `device.gpuTier`, `reducedFeatures` | renderer quality reduction after memory pressure; optional features dropped |
| `device.devicePixelRatio`, `cssWidth`, `cssHeight`, `refreshHz` | view and measured display rate |
| `device.userAgent`, `platform`, `hardwareConcurrency`, `deviceMemoryGb` | host, where exposed |
| `quality` | `{qualityTier, settings}`: the settings in effect when the benchmark started |
| `qualityTiers` | reserved for automatic tier assignment (null for now) |
| `boot` | navigation start to the first submitted frame and to the first converged frame |
| `memory` | peak and live tracked GPU bytes (buffers and textures the renderer created; swapchain and driver memory excluded) |
| `profilingOverhead` | see below |
| `runs[]` | one record per scene × optics × canvas |
| `summary` | `{runs, ok, skipped, failed, flightFpsByGroup, heaviestPass, gate}` (see the 60 fps gate below) |
| `errors` | messages of failed runs |

Each run:

| field | meaning |
| --- | --- |
| `id`, `scene`, `group`, `optics`, `canvas` | identity, e.g. `i60/film/dpr1` |
| `status`, `reason` | `ok`, `skipped` (with reason), `failed` (error), `cancelled` |
| `requested`, `actual` | canvas size asked for and drawn (the renderer may clamp to device limits) |
| `load` | `{firstFrameMs, settledMs, timedOut}` from the scene or optics change to the first completed frame and to the first frame with nothing left to refine |
| `edits` | once per scene: `model` (dust +5 %) and `detector` (metering pattern) edits, same timing fields |
| `phases.flight`, `.hold`, `.reverse` | `PhaseSummary` |
| `peakTrackedBytes` | peak tracked GPU bytes during the run |
| `frames` | `{columns, rows}`: one row per display callback (see below) |

`PhaseSummary`:

| field | meaning |
| --- | --- |
| `callbacks`, `rendered` | display callbacks; frames submitted |
| `detectorOnly` | rendered frames that reused the optical samples (detector and display only) |
| `coalesced` | callbacks that wanted a frame but the GPU queue was full or the catalogue was not ready |
| `posesSkipped` | scripted poses never drawn because frames took longer than 1/60 s |
| `wallMs` | from the phase's first display callback to the first callback of the next phase (the last phase ends at the first callback past the final pose) |
| `fps` | `rendered × 1000 / wallMs`: frames the renderer actually submitted per second of phase wall time. Callbacks that drew nothing (`idle`) or were deferred (`coalesced`) count against it. Null for the hold, which is not a frame-rate measure (below) |
| `idleFraction` | share of callbacks with nothing to draw (`idle` rows) |
| `convergedMs` | hold only: first hold callback to the first callback after which no full frame is needed (an idle callback, or a rendered frame that leaves nothing to refine); null if the hold never converges. Detector-only frames for exposure adaptation can follow |
| `idleAfterMs` | hold only: first hold callback to the first idle callback; null if the renderer drew in every hold callback |
| `onTimeFraction` | frame intervals within 1.5 refresh periods |
| `droppedFrames` | Σ (round(interval / refresh) − 1) over rendered intervals |
| `intervalMs` | display-callback interval between consecutive rendered frames |
| `cpuMs` | wall time of one session frame on the main thread (catalogue, LOD, encode, submit) |
| `renderCpuMs` | the renderer's own CPU stage total |
| `submitToDoneMs` | submission to queue completion (`onSubmittedWorkDone`); available without timestamps |
| `gpu.coverage` | rendered frames that have timestamp results (the 3-slot readback ring can be busy) |
| `gpu.spanMs` | first pass start to last pass end |
| `gpu.passes` | `Dist` per stage: `grid`, `march`, `cullSortRaster`, `scene`, `telescope`, `detector`, `film`, `display` |
| `byKind.full`, `byKind.detector` | `{frames, cpuMs, submitToDoneMs, gpuSpanMs}` over full frames (the scene redrawn) and detector-only frames (the last optical samples re-metered and re-displayed) |

Stages map to the renderer's timestamp slots: `grid` = dust deposit + extinction
splat and resolve; `march` = dust volume march; `cullSortRaster` = LOD spawn, clear,
cull, prefix, scatter, sort and tile raster (and the supplementary layers' raster);
`scene` = scene resolve and field tiles; `telescope` = telescope optics; `detector` =
auto-exposure metering (detector noise itself is drawn in the display compose);
`film` = the whole film chain; `display` = sky compose, noise and display transform.

Frame rows have the columns `t` (ms from the first callback of the run), `phase`,
`pose`, `kind` (`full`, `detector`, `coalesced`, `idle`), `intervalMs`, `cpuMs`,
`renderCpuMs`, `submitToDoneMs`, `gpuSpanMs`, one `<stage>Ms` per stage,
`activeSplats` and `refining` (rendered frames: 1 when work was left to refine, that is LOD spawns, dust accumulation or star fade-in; otherwise null).

### The hold

A held camera is not a frame-rate test. After the camera stops the renderer draws a
few full frames while work is left to refine (LOD spawns, dust accumulation, star
fade-in), then detector-only frames while auto exposure adapts (the adaptation window
is 5 × `adaptationTimeSec` after the last camera move, 4.25 s by default, longer than
the 2 s hold), then nothing. Schema v1 divided rendered frames by hold wall time, so
the few slow full frames and the callbacks spent waiting on them set the number (on
the M3 Pro at DPR 1, `i60` survey: 5 full frames at ~128 ms GPU and 56 detector frames
at ~2.5 ms). Hold `fps` is therefore null. Read the hold as `byKind` (cost per full
and per detector frame), `idleFraction`, `convergedMs` and `idleAfterMs`. Film with
manual exposure has no adaptation window, so its hold goes idle once converged.

### The 60 fps gate

`summary.gate` is the pass/fail the renderer is held to: the `flight` phase, the
`survey` look, the `dpr1` canvas (the app draws at CSS pixels), budget 16.7 ms.

| field | meaning |
| --- | --- |
| `phase`, `optics`, `canvas`, `budgetMs`, `budgetRefreshes` | the gate's conditions (`GATE` in `scenarios.ts`); the budget in refresh periods when the refresh rate is known |
| `scenes.<id>` | `{group, status, frames, intervalP50Ms, intervalP95Ms, pass}` for that scene's gate run; `status` is `not-run` when the suite did not include it |
| `groups.<group>` | the same over the pooled frame intervals of the group's scenes (inside: sun, arm, disc; outside: close, edge, i60, face; multi: antennae, minor, triple), with `scenes` and `missing` |
| `pass` | true when every group passes; false when any fails; null otherwise |

A scene passes when both its p50 and p95 rendered-frame interval are within the
budget. When the display refresh is measured, intervals are judged in whole refresh
periods (`budgetRefreshes`: 1 at 60 Hz, 2 at 120 Hz), so timer jitter or millisecond
rounding around a met vsync never fails a frame; the reported p50 and p95 stay raw. A group passes when all its scenes ran and its pooled p50 and p95 are within
the budget; with a scene missing it is null, unless the measured scenes already fail
it. Intervals are display-callback times between consecutive rendered frames, so a
deferred or skipped callback shows up as a long interval.

`profilingOverhead`: on one scene (`i60`, DPR 1) the flight is replayed with
profiling alternately on and off in blocks of forced full frames. `on` and `off` hold
`{frames, cpuMs, intervalMs, submitToDoneMs}`; `delta` is on − off of the medians.
GPU time cannot be read with timestamps off, so `submitToDoneMs` is the GPU-side
proxy.
