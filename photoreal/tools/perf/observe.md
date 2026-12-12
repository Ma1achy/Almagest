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
