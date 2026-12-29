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

### Phones and lost devices

Runs go survey at DPR 1 first, then survey at native size (the gate), then the other
optics at DPR 1 and at native size, so the data that matters lands before the heavier
optics, and each look has a DPR 1 run to project the larger canvas from. The screen is kept awake during a suite (Screen Wake
Lock, where supported). Before each run the runner checks what the device can
take; a run it cannot take is `skipped` with a `limit` record and the numbers:

- `texture`: the canvas exceeds `maxTextureDimension2D`, or a rgba32float per-pixel
  buffer exceeds `maxStorageBufferBindingSize`/`maxBufferSize`.
- `memory`: the estimate exceeds the budget. Just before the first native run the
  runner measures live tracked bytes at the DPR 1 size and at 1.5× its area, with the
  last scene and optics (a few seconds);
  the estimate is the heaviest same-optics DPR 1 run (or that base) plus 1.5 × bytes
  per pixel (at least 32) × the extra pixels, plus 24 bytes per canvas pixel for the
  swapchain (three rgba16float images, which no tracker sees). Browsers do not expose GPU memory, so
  the budget is a heuristic: half of `navigator.deviceMemory` where available, else
  1.5 GB on phones and tablets and 4 GB on desktops. `?benchBudgetMB=<n>` overrides
  it (0 turns the check off).
- `gpuTime`: on a phone or tablet, a larger canvas whose GPU time for the longest
  frame (the larger of the flight p99 and the hold maximum of `gpuSpanMs`, else of
  `submitToDoneMs`), projected by area from the same scene and optics at DPR 1,
  exceeds 1.5 s
  (`memoryBudget.frameGpuBudgetMs`). This guards against the OS ending long GPU work;
  the threshold is a guess, not a measured iOS limit. `?benchMaxGpuMs=<n>` overrides
  it, 0 turns it off.
- `deviceLost`: the device was already lost at DPR 1 in this optics mode (survey at
  DPR 1 gets a second chance), or above DPR 1 with no ladder step left below the
  smallest lost canvas.

The canvas ladder: after a loss on a canvas larger than DPR 1, a later run on a
canvas at least that large goes ahead on the largest canvas of the ladder (the DPR 1
area × 2.25^k, one quality tier per step, same aspect) below the smallest lost
area. It is `ok` with `limit.kind: "ladder"` and `actual` the size it drew; the gate
does not count it for its canvas (scene status `ladder`). A loss there steps the next
run down again.

When the device is lost or rebuilt during a run, the run is `failed` with
`reason: "device lost: …"` (the browser's loss reason and message) and `actual` the
canvas it was drawing; its `limit` gives the pre-run memory estimate and the peak
tracked bytes apart. The runner then waits for the app to reconnect. If no device
returns within 20 s (`?benchRecoveryMs=` changes the wait), or at once when the
browser refuses a new adapter on the page (WebKit after a loss), the page reloads
and continues from the next run; at most six reloads, after which the remaining runs are recorded as not reached
and the partial report is offered. After every run the state needed to continue is
kept in `sessionStorage` for the tab, with a marker for the run being drawn, so a
page the system ends mid-suite also resumes when it reloads: the run it died in is
recorded as `failed` ("the page was ended during this run") and counts as a loss. `deviceEvents` logs every loss, recovery, reload,
resume and star-worker restart. A checkpoint from an older report schema is discarded.

Outside the benchmark the renderer itself keeps every submit to about 120 ms of GPU
time (the dust march goes in budgeted submits, and in row bands when one march is
longer), treats an unexplained loss like memory pressure (one quality tier down),
and remembers the largest render area the device held before such a loss, per
adapter, screen, pixel ratio and build (`device.safeAreaPx`; the benchmark probes its
own ladder above it). When the browser refuses a new adapter the page reloads, keeping
the view, at most three times in five minutes.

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

Canvas: `native` (CSS size × devicePixelRatio) and `dpr1` (CSS size). `native` is the
target: full device resolution, which the gate scores. `dpr1` is the CSS-pixel canvas,
upscaled, kept as a second line. On a DPR 1 display `native` is skipped as a duplicate
and the native gate reads the `dpr1` runs.

Runs go in four passes: survey at DPR 1, survey at native, other optics at DPR 1,
other optics at native; each pass is grouped by scene. Model and detector edits are
timed once per scene, in the first pass.

Suites: `standard` (every scene in `survey` at both sizes, plus `hst`, `film` and
`eye` on `sun`, `i60` and `antennae`: 38 runs), `full` (every combination: 80 runs),
`gate` (every scene in `survey` at both sizes, no edits or overhead block: 20 runs)
and `short` (three shortened runs on `i60`: survey at DPR 1 and native, film at DPR 1; for the test suite).

To profile one case, cut a suite down with comma lists in the URL: `?benchmark=standard&benchScenes=sun,disc&benchOptics=hst&benchCanvases=native`.

## Profiling gate

Timestamp queries (resolve, copy and map per frame) run only while something reads
them (cache audit #15): the Performance panel is on screen, the benchmark runs, the
page has `?profile=1`, the headless entry is in use, or `recordScriptedRafSequence`
runs. The device still requests `timestamp-query`, so switching needs no new device.
Rendering is otherwise identical. The report measures the cost of profiling itself
(`profilingOverhead`).

## Report schema, version 5

`schema: "rosse.benchmark"`, `schemaVersion: 5`. Version 5 added the canvas ladder
(`limit.kind: "ladder"`), `limit.peakBytes`, the swapchain in the memory estimate,
`device.safeAreaPx` and the `workerRestart` device event; the GPU time guard reads the
longest frame. Version 4 moved `summary.gate` to the
native canvas, added `summary.gateDpr1` and ran survey at native before the other optics. Version 3 added `aborted`,
`reloads`, `deviceEvents`, `memoryBudget`, `device.deviceLimits`, `runs[].limit`
and the DPR-1-first run order; version 2 the hold metrics and the gate. Types and the validator are in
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
| `aborted` | why the suite ended early without a cancel (no graphics device, too many reloads), else null |
| `reloads` | page reloads taken to recover a device |
| `deviceEvents[]` | `{t, at, run, kind, reason}`: `t` ms since the suite started (continues across reloads), `at` ISO time, `kind` one of `lost`, `recovered`, `unavailable`, `reload`, `resumed`, `workerRestart` |
| `memoryBudget` | `{budgetBytes, source, mobile, jsHeapLimitBytes, frameGpuBudgetMs, baseBytes, perPixelBytes}`: the budgets runs are checked against, how they were chosen, and the calibration (null until measured) |
| `build` | `{app, version, commit, dirty, mode, platform}` |
| `device.adapter` | `{vendor, architecture, device, description, isFallbackAdapter}` as the adapter exposes them |
| `device.adapterFeatures`, `deviceFeatures`, `limits`, `deviceLimits` | adapter features, the features the device was created with, adapter limits, the limits of the device the renderer created |
| `device.shaderF16`, `subgroups`, `timestampQuery` | availability on the adapter (`timestampQuery`: on the device) |
| `device.gpuTier`, `reducedFeatures` | renderer quality reduction after memory pressure; optional features dropped |
| `device.devicePixelRatio`, `cssWidth`, `cssHeight`, `refreshHz` | view and measured display rate |
| `device.userAgent`, `platform`, `hardwareConcurrency`, `deviceMemoryGb` | host, where exposed |
| `device.safeAreaPx` | render area (pixels) this device learned to hold after an unexplained loss, for this build; null when none |
| `quality` | `{qualityTier, settings}`: the settings in effect when the benchmark started |
| `qualityTiers` | reserved for automatic tier assignment (null for now) |
| `boot` | navigation start to the first submitted frame and to the first converged frame |
| `memory` | peak and live tracked GPU bytes (buffers and textures the renderer created; swapchain and driver memory excluded) |
| `profilingOverhead` | see below |
| `runs[]` | one record per scene × optics × canvas |
| `summary` | `{runs, ok, skipped, failed, flightFpsByGroup, heaviestPass, gate, gateDpr1}` (see the 60 fps gate below) |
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
| `limit` | `{kind, estimateBytes, budgetBytes, peakBytes, detail}` when the run was skipped, failed or laddered for lack of device resources (`memory`, `texture`, `gpuTime`, `deviceLost`, `ladder`; see above), else null. `estimateBytes` is the pre-run estimate, `peakBytes` the peak tracked during a lost run |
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
`scene` = the scene draw (`fs_main` of `sky-and-lensing.wgsl`: the composed foreground over the procedural sky, deep field, local group, foreground stars and cirrus; slot 19), the field-tile compute (`field-tiles.wgsl`, light-cone galaxies at sub-0.35"/px survey scales; slot 28) and the per-filter scene draws; `telescope` = telescope optics; `detector` =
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
`survey` look, the `native` canvas (full device resolution), budget 16.7 ms.
`summary.gateDpr1` is the same record for the `dpr1` canvas, a second line that shows
the cost of resolution. On a DPR 1 display both read the `dpr1` runs.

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
