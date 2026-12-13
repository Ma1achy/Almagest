# Observe frame budget

Run `npm run perf:observe` in photoreal for the launch view and flight.
Append `-- --orbit` for the launch orbit alone, or `-- --webkit --orbit` for
Playwright WebKit with the iPhone 13 device descriptor. Set
`GALAXY_GPU_LOCK` to coordinate runs on a shared GPU. Use a production
build without capture mode.

The gate times 60 submission intervals after 40 warmup frames. It counts
coalesced ticks against the budget and checks every submitted frame for
the requested canvas dimensions, full catalogue and completed stellar
generation. The thresholds are 60 fps desktop and 30 fps mobile. The
measurement covers application submissions. Compositor presentation can
differ. Flight is a separate stress test and also affects the exit code.

Chrome uses Metal, a 1920×1080 desktop viewport, and a 390×844 mobile
viewport at DPR 3 with touch input, a low-power adapter request and 4×
CPU slowdown. The renderer's native dimensions are CSS pixels. The
mobile simulation delays queue completions to twice the last measured
GPU span. Playwright WebKit uses the host GPU with a 390×664 viewport.
Neither environment establishes performance on a physical iPhone.

The JSON rows contain median GPU milliseconds from asynchronous WebGPU
timestamp queries. When the browser lacks timestamp support, only the
end-to-end queue fence and CPU measurements are available and the GPU
slowdown cannot be modelled. Metal can overlap passes. The total span
and individual pass medians need not sum. The scene timer excludes
earlier compute work and ends before telescope convolution and metering.

## Full-quality comparison

The baseline uses the launch camera with dynamic scaling and slow-frame
recovery disabled, unrestricted visible star generation and the corrected
timestamp decoder. Both runs use the same scene, exposure and orbit.
The tiled sky pass shares catalogue candidates across 8×8 pixels. Each
pixel evaluates its original light profiles in the original summation
order. Snapshots use the scalar traversal for comparison. Physical survey cameras retain the scalar path. During validation
SDSS convolution made one channel differ by one code value in the
640×480 comparison when it used the tiled path. Multi-filter draws
also need the telescope result buffer for accumulation.

For stationary views the last submission owns the optical image and
luminance histogram. Adaptation and live detector noise can continue
without repeating the scene. Input, offscreen draws, resource changes
and continuous benchmarks invalidate or bypass reuse.

### Orbit measurements on the shared Mac

Values show baseline → optimized. GPU times are milliseconds. Host
load varied substantially between runs. WebKit reported overlapping
timestamps, including a zero-length residual for display composition.
Its component measurements should be interpreted with particular care.

| Metric | Chrome desktop | Chrome mobile simulation | WebKit iPhone viewport |
|---|---:|---:|---:|
| Frames/s | 26.090 → 54.531 | 50.710 → 60.060 | 60.000 → 44.710 |
| GPU span | 32.256 → 16.602 | 9.264 → 6.000 | 7.944 → 5.683 |
| LOD spawn | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Clear | 0.005 → 0.005 | 0.002 → 0.002 | 0.003 → 0.003 |
| Cull and count | 0.092 → 0.111 | 0.091 → 0.090 | 0.092 → 0.103 |
| Extinction splat | 0.144 → 0.136 | 0.106 → 0.132 | 0.124 → 0.163 |
| Extinction resolve | 0.074 → 0.071 | 0.066 → 0.066 | 0.092 → 0.084 |
| Lighting | 0.116 → 0.064 | 0.086 → 0.073 | 0.076 → 0.073 |
| Prefix | 0.107 → 0.071 | 0.068 → 0.057 | 0.047 → 0.057 |
| Scatter | 0.232 → 0.223 | 0.050 → 0.049 | 0.091 → 0.091 |
| Sort | 1.346 → 1.251 | 0.387 → 0.374 | 0.427 → 0.926 |
| Raster | 7.500 → 7.257 | 3.909 → 3.884 | 3.532 → 3.621 |
| Ray march | 1.031 → 0.972 | 0.302 → 0.289 | 0.288 → 0.283 |
| Bilateral | 0.133 → 0.092 | 0.032 → 0.032 | 0.112 → 0.072 |
| Field tiles | 0.000 → 2.937 | 0.000 → 0.636 | 0.000 → 0.764 |
| Scene | 21.011 → 2.985 | 4.324 → 0.534 | 3.264 → 4.246 |
| Telescope | 0.718 → 0.654 | 0.082 → 0.078 | 0.067 → 0.064 |
| Exposure | 0.122 → 0.108 | 0.022 → 0.021 | 0.021 → 0.020 |
| Display | 0.471 → 0.424 | 0.076 → 0.075 | 0.000 → 0.000 |

Each orbit used 34,951 active splats. Supplementary filters were inactive.
Desktop orbit missed the 60 fps target. Desktop flight also missed the
gate, at 11.28 fps and 74.50 ms raster time. The throttled Chrome mobile
flight measured 33.31 fps. These are single runs.

A second paired orbit run with the final build measured 28.79 → 54.53 fps
on Chrome desktop, 48.67 → 59.96 fps in the Chrome mobile simulation and
60.00 → 59.06 fps in Playwright WebKit.

## Round 2 on Chrome Metal

The paired runs below compare 0b748b2 with the revised tile pipeline on
the same shared Mac. Desktop missed 60 fps in both modes. Mobile emulation
cleared 30 fps in both modes. Physical iPhone performance remains unknown.
The previous 54.5 fps desktop orbit did not reproduce on the baseline.
Small differences, including the raster deltas, are within observed run
variation. Mobile orbit slowed slightly. Timing values are medians in ms
except for fps and the count of main-thread tasks of at least 50 ms during
the 60 intervals. CPU time measures the synchronous renderer call.

| Metric | Desktop orbit | Desktop flight | Mobile orbit | Mobile flight |
|---|---:|---:|---:|---:|
| Frames/s | 41.864 → 42.848 | 10.138 → 10.665 | 56.206 → 55.417 | 30.257 → 31.571 |
| Renderer CPU | 0.600 → 0.700 | 1.700 → 1.700 | 2.100 → 2.000 | 7.200 → 6.900 |
| Long tasks | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| Hierarchy CPU | 0.200 → 0.300 | 0.700 → 0.700 | 0.500 → 0.500 | 3.200 → 3.000 |
| Starfield CPU | 0.100 → 0.100 | 0.600 → 0.600 | 0.100 → 0.100 | 2.300 → 2.100 |
| Uniform upload CPU | 0.200 → 0.200 | 0.200 → 0.200 | 0.800 → 0.900 | 0.900 → 0.900 |
| LOD spawn CPU | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| GPU span | 17.703 → 17.415 | 94.958 → 92.391 | 6.493 → 6.432 | 16.190 → 16.819 |
| LOD spawn | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Clear | 0.005 → 0.006 | 0.019 → 0.014 | 0.002 → 0.002 | 0.003 → 0.003 |
| Cull and count | 0.118 → 0.113 | 0.822 → 0.813 | 0.091 → 0.091 | 0.174 → 0.181 |
| Extinction splat | 0.140 → 0.142 | 0.151 → 0.170 | 0.130 → 0.138 | 0.135 → 0.138 |
| Extinction resolve | 0.074 → 0.074 | 0.319 → 0.321 | 0.066 → 0.069 | 0.084 → 0.207 |
| Lighting | 0.118 → 0.112 | 0.061 → 0.058 | 0.077 → 0.065 | 0.032 → 0.039 |
| Prefix | 0.106 → 0.109 | 0.046 → 0.041 | 0.053 → 0.045 | 0.028 → 0.029 |
| Scatter | 0.241 → 0.108 | 4.047 → 0.586 | 0.058 → 0.089 | 0.433 → 0.129 |
| Sort | 1.263 → 1.169 | 3.957 → 3.743 | 0.374 → 0.357 | 0.551 → 0.455 |
| Raster | 7.528 → 7.422 | 74.460 → 73.966 | 4.274 → 4.102 | 12.177 → 12.055 |
| Ray march | 0.966 → 0.922 | 2.087 → 1.932 | 0.296 → 0.264 | 0.355 → 0.324 |
| Bilateral | 0.093 → 0.087 | 0.312 → 0.235 | 0.036 → 0.036 | 0.058 → 0.039 |
| Field tiles | 3.518 → 3.489 | 0.000 → 0.000 | 0.743 → 0.746 | 0.000 → 0.000 |
| Scene | 3.107 → 3.118 | 4.228 → 5.124 | 0.530 → 0.533 | 0.718 → 0.681 |
| Telescope | 0.650 → 0.624 | 2.109 → 2.060 | 0.078 → 0.077 | 0.082 → 0.214 |
| Exposure | 0.103 → 0.098 | 0.124 → 0.118 | 0.020 → 0.019 | 0.021 → 0.022 |
| Display | 0.415 → 0.404 | 0.497 → 0.615 | 0.075 → 0.074 | 0.074 → 0.082 |
| Filter raster | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Filter scene | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |
| Filter telescope | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 | 0.000 → 0.000 |

### Flight diagnosis

Desktop flight increased active splats from 34,951 to 38,606 but the
final frame's tile pairs rose from 198,955 to 2,185,128. Peak tile demand
fell from 1,644 to 412. Flight spreads work across the screen. No tiles
spilled and every tile's scatter count matched demand. In a separate
instrumented flight frame near the start of the path, each pixel visited
279 entries on average. About 256 passed the rectangle test and 187
reached chord shading, including 128 diffuse stellar splats. That amounts
to about 387 million shaded chords at 1080p. Even the raster pass alone
takes over four 60 Hz frame budgets. There were no supplementary filter
repeats to eliminate.

A separate Chrome trace on the baseline covered 61 submissions per mode.
Orbit issued 366 buffer writes totalling 16,623,964 bytes. Flight issued
412 totalling 31,165,612 bytes. The main thread recorded one GC event in
orbit (0.527 ms) and four in flight (maximum 2.554 ms). Neither segment
created shaders or render/compute pipelines or posted worker messages.
The harness steps position directly, so it does not exercise velocity-driven
prefetch. Each submission scheduled one asynchronous timestamp map and
one queue completion. Neither waits synchronously in render.

### Output checks

Run `npm run perf:observe -- --proof` separately from timing. Use the
same harness against both builds. With detector noise frozen, the probe
hashes the full interactive f32 emission and transmittance buffers in
order, including optical depth and overdraw. Each row below matched
0b748b2. The same eight comparisons passed with `?g2=1`. In a separate run
at those poses, the second 640×480 calibrated readback after a warmup
also matched byte for byte in all eight default-renderer cases. These
checks cover sampled poses on Chrome Metal.

| View | Pose | SHA-256 |
|---|---:|---|
| Desktop orbit | 40 | 672c2a76789d1e81269e65ac9a612929cf9a54d438ba8227175ab09ed38a7eb8 |
| Desktop orbit | 80 | b79cbc6002a1954d97b807a06e2dc3caff01d10ce6fdf14ecbbed2b75d6dff00 |
| Desktop flight | 40 | 828838367616d769e4e9922d54cd149047cfdc91a2ecc3106b820d49d3188843 |
| Desktop flight | 80 | eeea3c5e2637413af802ce4baf5c01566711846bdcdb73a772352f7750d05125 |
| Mobile orbit | 40 | 0cb85936bc7473c485752bdcc3562938a06f06a60ce44c4b1d12f9c2c33aacb9 |
| Mobile orbit | 80 | d12c7b04303a2f6d3754d0ec86b7d08e587cf5b4c166b923951fb0f0b3a4226a |
| Mobile flight | 40 | b7dfa746aa876d9a502530f5fff4e2ad784d1a2cc189b0e54d5ffcf0f830f566 |
| Mobile flight | 80 | c572ee76f3f6b131b71343a160a453212eeba49cfcbdfa9181ffe867fedbdaae |

Scatter assigns each column in a row to one lane by its remainder modulo
16. The packed sort still orders by depth then unique primitive index.
Padding with UINT_MAX cannot increase a real key's rank. The tile mask
encodes the original inclusive X interval and four-row Y interval as two
bit sets. Each pixel tests membership in both. The point-star marker is
outside both sets. The display path skips an unused erf calculation.
Every pixel still checks the original transmittance threshold on every
entry. Only the workgroup vote to stop loading batches is less frequent.

Moving the transmittance check or specialising the shader for a pinhole
camera changed raw hashes in experiments. Neither change shipped. The
shader retains f32 integration, support, sampling and summation order.

## Round 3 on Chrome Metal

Two interleaved pairs (922014f, candidate, 922014f, candidate) on the
shared Mac, with concurrent jobs. One-minute load averages were about
4–5 during timing. Each run used 40 warmup frames and 60 measured
intervals. Mobile is Chrome at 390×844, 4× CPU throttling and simulated
half GPU throughput on the host GPU. Desktop is 1920×1080. All runs
used the interactive defaults, full scale, no catalogue reduction and
no spills. The small sample gives no guarantee on other hardware.

| View | Raster ms A1 → B1 | Raster ms A2 → B2 | Mean GPU span ms A → B | Mean fps A → B |
|---|---:|---:|---:|---:|
| Desktop orbit | 7.081 → 5.484 | 7.014 → 5.498 | 16.45 → 14.94 | 55.82 → 59.99 |
| Desktop flight | 71.216 → 67.332 | 71.601 → 67.684 | 80.59 → 76.49 | 12.32 → 12.91 |
| Mobile orbit | 5.925 → 4.371 | 5.286 → 4.159 | 8.89 → 7.55 | 55.12 → 59.04 |
| Mobile flight | 11.431 → 11.074 | 11.555 → 11.021 | 13.22 → 12.79 | 37.92 → 39.36 |

### What changed

Each 16×16 tile now runs as four independent 16×4 workgroups. The Z
index selects rows 0–3, 4–7, 8–11 or 12–15. The original tile origin,
pixel coordinates, 64-entry batches, ordered list and transmittance
tests are unchanged. Each strip repeats the shared loads but can retire
independently. Spill workers still gather, sort and render whole tiles.

For a pinhole stellar chord, let D be the whitened ray length, F the
visible fraction, I the quadrature integral and ρ the stored density
after exponentiation. The star count is ρ F I pitch² / D. The shader
bounds 1/D across the tile using the largest component lower bound.
The closest point satisfies |t| D ≤ |o| by Cauchy-Schwarz. Multiplying
the conditional mean correction by D √F gives at most 0.399 / √F,
below 40 for every surviving chord. This bounds √F |pitch| even for
a clipped chord. A separate footprint guard ensures two-point quadrature
on each axis, hence I ≤ 1. The shader pads the bound and requires a
count below 15 to bypass a function that returns exactly one up to 30.
It restores zero opacity in place of the packed density. All other
chords use the original path.

In a separate instrumented desktop flight frame at pose 40, the bound
covered all 127.24 eligible chords per pixel on average. This avoids
setting up about 264 million stellar samples. Every Gaussian still
contributes in the same order. The actual fluctuation calculation was
already inactive for those samples. The saving is limited to its setup.

### Alternatives and limits

* The original pixel loop already stops at the reference opacity cutoff.
  A higher cutoff needs a bound on remaining emission, including bright
  point stars. Rebinning depth cannot remove the overlapping chords that
  pass support and clipping in front of that cutoff.
* Per-tile Gaussian integrals do not determine individual pixel values.
  Distinct Gaussians do not generally sum to one Gaussian with matching
  moments. Intervening extinction, per-ray clipping, quadrature and
  textured dust also prevent replacing the near field with an analytic
  coarse volume under the requested error bound. These were rejected
  analytically. No approximation was timed as a valid candidate.
* Exploratory desktop runs with 16×4 strips alone gave 5.61 ms orbit
  and 74.88 ms flight. A separate pinhole fast path changed raw hashes
  and was discarded. Desktop flight remains far above 16.67 ms.

### Image comparison

Use the same version of `tools/perf/observe.mjs` on both trees with
`--proof`. For reproducible canvas bytes the probe pins interactive
detector frame 7 and disables exposure adaptation. It copies the canvas
before presentation. These fixed settings change the reference hashes
from round 2. The original probe also reproduced all eight round 2 hashes
on the new shader.

Both f32 buffers (including optical depth and overdraw) and RGBA8 canvas
bytes matched 922014f by SHA-256 at poses 40 and 80 in all four views,
both with default settings and with `--g2`. This gives zero observed
linear error and 100% identical displayed pixels across 16 comparisons.
These checks cover sampled views on Chrome Metal. SHA-256 of the eight
newline-terminated JSON records from each `node tools/perf/observe.mjs
--proof` run, in harness order, matched for both builds.

| Renderer | Digest of stdout |
|---|---|
| Default | `813bd6426fd609db411f4972875db5cea5dfe18c11d39e1ce6c852307cb90e69` |
| `--g2` | `bcf8535c0b8647a9ec5cb402bab6dbd3514962fdd5fbb21b8f4e8e9d60eca531` |

## Projected light cone

The 8×8 pass now streams 64 projected profiles at a time from the 16×16
cone bins. A halo-deflected ray that crosses into a different bin uses
its own ordered list. Foreground stars and local companions remain in
scene composition. Camera velocity no longer scales the background.

For a comparison that holds the new sky fixed, replace the body after
the density calculation in `field_tiles` in a separate build with

```wgsl
if (all(id.xy<vec2u(obs.screen_cfg.xy))) {
  let sky = cone_field(pixel,pitch,density);
  tile_sky[id.y*u32(obs.screen_cfg.x)+id.x] = vec4f(sky,1);
}
```

Run the round 3 probes on both builds. On Chrome Metal, all 16 raw
and display hashes matched this unbatched compute reference. The eight
default 640×480 calibrated readbacks also matched after warmup. Forcing
the fragment path instead matched the default display hashes but changed
all eight G2 display hashes. The stage matters for this comparison.
Against 0718d2d the foreground buffers matched in all 16 cases and
the new sky changed all 16 display hashes.

| Renderer | SHA-256 of proof stdout with the cone |
|---|---|
| Default | `91f9c2033fb32538e213e4c60c5a97083ef59547319a5f4eaef1b9b5897b049b` |
| `--g2` | `5a2c9649dd7ad2dba9634f5e099081585e03eaa12eb1aad85dbdc2c8c50a2995` |

Three alternating runs of the production builds with the same orbit
probe gave these Chrome Metal results. Each row reports the median.
The mobile simulation includes 4× CPU throttling. Its projection work
increased CPU time even as the GPU span fell.

| View | 0718d2d fps | Cone fps | GPU span ms before → after |
|---|---:|---:|---:|
| Desktop | 58.97 | 59.98 | 15.17 → 11.82 |
| Mobile simulation | 59.90 | 58.06 | 6.75 → 6.18 |

The desktop median narrowly missed the strict 60 fps gate. Unpaired
mobile runs varied more widely, including one at 16.37 fps with a
29.16 ms GPU span.
