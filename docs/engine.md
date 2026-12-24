# Rosse photoreal

A procedural, physically based galaxy renderer for the browser (WebGPU). It is built to match real observational data and images: what a survey, a telescope, a film camera or an eye would record of a galaxy seen from outside, edge-on or from inside its disc.

- Scenes are generated procedurally. Data (SDSS stamps, Galaxy Zoo 2 votes, survey and Milky Way references, measured instrument PSFs) calibrates the parameters and checks the output; it is not rendered directly.
- Resolved point sources (stars) are drawn as points. All diffuse light, gas and dust is integrated in one volumetric ray march.
- A physical camera, telescope, detector and film model turns the linear scene into an image.
- The architecture leaves room for optional neural components later. None exist yet.

The repository root (`src/`, `docs/adr/`, `README.md`) is the original hand-drawn ink-and-chalk Rosse engine. This directory is a separate engine with its own package and build.

**Historical names.** The engine started as a Gaussian-splat renderer for Galaxy-JEPA's Stage S0. The branch `feat/photoreal-splats`, the package name `@galaxy-jepa/splat-web`, the `test:parity` script, and `splat-*` file and symbol names date from then. They are identifiers and are kept as they are.

## Pipeline

One pipeline renders every scene. Morphologies, mergers, the Milky Way and observing modes are parameters of it.

| # | Stage | What happens | Where |
|---|---|---|---|
| 1 | Catalogue | Each galaxy is a `GalaxySpec` emitted by one component model in its own frame and placed by a deformation map, so mergers use the same code as isolated galaxies. Components: stellar populations, clusters, H II regions, dust and gas parameters. Galaxy Zoo 2 vote rows map to parameters. Built in a worker. | `src/photometric/scene/`, `procedural.ts`, `subsystems/`, `presets.ts`, `from-votes-photometric.ts`, `milky-way.ts`, `catalogue-worker.ts` |
| 2 | Grids | Gas and dust fields from the galaxy model (gas response, ionisation, GAMER dust structure) are deposited into a clipmap that follows the camera. Unresolved stellar light goes into stellar grids that share its spacing and stay centred on the galaxy. | `physics/gas/`, `physics/dust/`, `dust-volume.ts`, `stellar-volume.ts`, `scene/stellar-tree.ts`, `src/shaders/photometric/dust-volume-*.wgsl`, `src/shaders/photometric/gas-maps.wgsl` |
| 3 | Volume march | One front-to-back march integrates gas, dust and unresolved starlight together. It also records the optical-depth profile along each ray so point sources get the transmittance at their own depth. | `src/shaders/photometric/dust-volume-march.wgsl`, `dust-volume.ts` |
| 4 | Points | Resolved stars and cluster members are binned into screen tiles, sorted and drawn, each attenuated by the marched column in front of it. Only resolved sources reach the tile lists. | `subsystems/camera-starfield.ts`, `subsystems/star-clusters.ts`, `subsystems/cluster-king.ts`, `src/shaders/photometric/tile-*.wgsl` |
| 5 | Optics / PSF | Strong lensing of background light, then one unit-integral PSF per band applied to the whole linear scene. PSFs are fitted to measured instrument responses (STPSF pupils, published effective PSFs). | `lensing.ts`, `observe/psf.ts`, `stpsf.ts`, `camera-optics.ts`, `gpu/telescope.ts`, `src/shaders/photometric/telescope.wgsl` |
| 6 | Detector | Electrons per native pixel: sky, dark current, read noise, full well and saturation. Each instrument lists its artefacts with the stage they belong to (cosmic rays, bleed and persistence at the detector). Device and survey data in `data/instruments/`. | `observe/detector.ts`, `observe/budget.ts`, `observe/telescope.ts`, `observe/artefacts.ts`, `src/shaders/photometric/sky-and-lensing/detector.wgsl` |
| 7 | Film | Optional film emulation: exposure, halation, grain, development and scanning for measured stocks and camera bodies. | `src/photometric/film/`, `src/shaders/photometric/film.wgsl`, `src/shaders/photometric/halation.wgsl`, `data/devices/`, `data/parts/`, `data/halation/` |
| 8 | Display | Survey palettes map bands to colour; tone families (survey, press, photo) set black and white from the frame; ACES 2 output to sRGB or Display P3; metering and auto-exposure. | `observe/tone.ts`, `gpu/display.ts`, `data/instruments/surveys.json` |

Paths without a directory are under `src/photometric/`. The per-frame GPU work is a pass graph (`src/photometric/gpu/frame-graph.ts`). `RendererSession` (`src/session/`) drives it with no UI; `headless.html` is the entry the batch and perf tools use. Linear readbacks are available at the `raster`, `scene` and `optics` taps in nMgy per render pixel; `src/photometric/observe/stages.ts` reserves names for the later stages.

## Design rules

- **One pipeline.** Morphologies, mergers, the Milky Way and viewing modes are parameters of one model. Extend the shared gas and dust model; do not add a separate code path that looks different.
- **Physical, not faked.** Colours, line emission, dust lighting and instrument effects come from physics and measured data, not tints or fixed ratios. Parameters carry their source, and unverified ones are marked as unverified (see the docs below).
- **Splats only for point sources.** Only resolved stars are drawn as primitives. Diffuse light, gas and dust go through the one volume march.
- **Every approximation optional.** Each approximation should be switchable off, down to a Raw mode with none. A single Raw mode is planned; today effects are switched individually, for example by choosing the `ideal_space` device.

## Run, test, deploy

Node 22 (CI uses 22; the PSF report needs 22.14 or later). From the root of the repository:

```sh
npm ci
npm run dev                  # Vite dev server on port 5178
npm run build                # typecheck, then production build to dist/
npm run preview
```

Checks:

```sh
npm run typecheck
npm run validate:wgsl        # parse every WGSL module; add `-- --native` to compile in Chrome
npm run test:unit            # Vitest, tests/unit/
npm run test:parity          # every Playwright suite in playwright.config.ts (historical name)
npm run generate:instruments # after editing data/instruments/
```

Playwright builds and serves a fresh preview itself (`tools/test-preview.mjs`) and needs Chrome with WebGPU. On the shared Mac, run GPU work inside the GPU lock (`LAB` is the folder that holds the shared `tmp/` and `refs/`), for example `zsh "$LAB/tmp/gpulock.sh" npx playwright test dust.spec.ts`; set `GPU_EXCLUSIVE=1` for timing runs. [tests/psf/README.md](../tests/psf/README.md) shows the full pattern.

Performance:

```sh
npm run perf -- --scenarios orbit,fly   # tools/perf/run.mjs: per-pass GPU timings of the current tree
npm run perf:gate                       # same, gated against tools/perf/baseline.json and budgets.json
npm run perf:observe                    # frame budget for the launch view and flight
```

The perf tools need `GALAXY_GPU_LOCK` (or `--gpu-lock DIR`; `--no-lock` is stamped into the results). See [tools/perf/observe.md](../tools/perf/observe.md). A motion harness (`tests/motion.spec.ts`) is on branch `perf/interactive` and an in-app benchmark is in progress on `feat/benchmark`; neither is on `feat/photoreal-splats` yet.

Deploy: [.github/workflows/photoreal.yml](.github/workflows/photoreal.yml) runs on every push to `feat/photoreal-splats` that touches `photoreal/`. It runs `typecheck`, `validate:wgsl` and `test:unit`, builds with `PHOTOREAL_BASE=/Rosse/` and publishes to GitHub Pages. Playwright suites do not run in CI; run them locally first. Before pushing, run Galaxy-JEPA's credential check over the outgoing commits from this checkout (`$JEPA` is a Galaxy-JEPA checkout):

```sh
"$JEPA/.venv/bin/python" "$JEPA/tools/credential_check.py" --env "$JEPA/.env" origin/feat/photoreal-splats..HEAD
```

Galaxy-JEPA's realism tools render this package: `tools/realism_loop/golden.py check --web-root <this directory>` for the golden scenes, and `GALAXY_WEB_ROOT=<this directory>` for `loop.py render` batches.

## Physics and calibration docs

Instruments and optics:
- [data/instruments/README.md](../data/instruments/README.md): instrument data and how it is generated.
- [data/instruments/EFFECTIVE.md](../data/instruments/EFFECTIVE.md): fitted delivered PSFs per band.
- [data/instruments/VERIFICATION.md](../data/instruments/VERIFICATION.md): parameter provenance per device.
- [tools/instrument-audit/stpsf/README.md](../tools/instrument-audit/stpsf/README.md): STPSF pupil reduction.
- [tests/psf/README.md](../tests/psf/README.md): PSF validation and report.
- [data/parts/OPTICS.md](../data/parts/OPTICS.md), [data/devices/README.md](../data/devices/README.md), [tools/film/halation.md](../tools/film/halation.md): film hardware, cameras and halation.
- [tools/auto-exposure.md](../tools/auto-exposure.md): first light, metering and deep-field checks.

Dust, gas and the Milky Way:
- [src/photometric/physics/dust/GAMER-DESIGN.md](../src/photometric/physics/dust/GAMER-DESIGN.md): dust structure model and its calibration.
- [tools/dust/](../tools/dust/): gas and dust studies (`G0`–`G2`, `ISM` to `ISM14`).
- [tools/milky-way/acceptance.md](../tools/milky-way/acceptance.md), [locks.md](../tools/milky-way/locks.md), [local-structure.md](../tools/milky-way/local-structure.md), [gpu-measurements.md](../tools/milky-way/gpu-measurements.md): the Milky Way seen from the Sun, checked against the sky.

Coordinates:
- [docs/nested-frames.md](nested-frames.md): nested frames, the moving camera origin, and precision from a planet to the edge of the universe.

Observation replay and performance:
- [tools/phase0/README.md](../tools/phase0/README.md), [RESULTS.md](../tools/phase0/RESULTS.md): survey observation replay and its limits.
- [tools/perf/observe.md](../tools/perf/observe.md), [tools/perf/tile-overflow.md](../tools/perf/tile-overflow.md): frame budgets and tile costs.
- [tests/device-loss.md](../tests/device-loss.md), [tests/safari.md](../tests/safari.md): device recovery and Safari checks.

## Planned

Not in this tree yet: a temporal denoiser, quality tiers, a single Raw mode, a Rust core and a native build, and optional neural components.
