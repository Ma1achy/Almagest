# Observe frame budget

Run `npm run perf:observe` in photoreal for the ideal camera, or append
`-- --default` for the launch survey (HST H-alpha with an extra filter pass).
Set `GALAXY_GPU_LOCK` to coordinate shared GPU runs. Use a production build
without capture mode. Chrome must be installed. The gate checks rounded
rendered frames per second over 60 submission intervals after 40 warmup
frames, targeting 60 desktop and 30 mobile. Coalesced ticks cost time.
This measures application throughput, not compositor presentation.
The probe also checks that a stopped fly view returns to native resolution.

Apple M3 Pro, Chrome/Metal, default spiral, ideal camera. Desktop uses
1920×1080 at DPR 1. Mobile requests low power, touch, 390×844 at DPR 3
and 4× CPU slowdown. CSS pixels set the original canvas size. The harness
models half GPU throughput by delaying queue completions to twice the last
timestamp span. It cannot change GPU clocks or reproduce iPhone Safari.
GPU medians below are native milliseconds before the simulated delay.
Each revision ran on the shared machine with variable background load.
Results are diagnostic, especially differences of a few milliseconds.

| Revision | View | Canvas | FPS | Cull/sort | Raster | Volume | Compose | GPU span |
|---|---|---|---:|---:|---:|---:|---:|---:|
| e5b3a1a | desktop orbit | 1920×1080 | 37.50 | 4.71 | 12.87 | 2.41 | 24.25 | 24.49 |
| e5b3a1a | desktop fly | 1920×1080 | 10.52 | 11.27 | 70.80 | 3.22 | 99.39 | 97.78 |
| e5b3a1a | mobile orbit | 390×844 | 31.32 | 1.59 | 3.81 | 2.74 | 15.76 | 14.39 |
| e5b3a1a | mobile fly | 390×844 | 23.37 | 2.15 | 10.56 | 1.12 | 22.25 | 20.56 |
| 57e8980 | desktop orbit | 1920×1080 | 39.56 | 4.15 | 14.30 | 2.53 | 4.51 | 23.48 |
| 57e8980 | desktop fly | 1920×1080 | 11.77 | 6.75 | 68.95 | 2.90 | 6.40 | 82.75 |
| 57e8980 | mobile orbit | 390×844 | 60.00 | 0.89 | 4.04 | 0.77 | 0.73 | 5.90 |
| 57e8980 | mobile fly | 390×844 | 31.06 | 1.20 | 11.47 | 0.66 | 1.10 | 13.91 |
| b69c349 | desktop orbit | 1920×1080 | 35.31 | 4.13 | 16.74 | 2.51 | 5.36 | 26.75 |
| b69c349 | desktop fly | 1920×1080 | 10.28 | 6.78 | 82.35 | 2.94 | 6.22 | 95.88 |
| b69c349 | mobile orbit | 390×844 | 60.07 | 0.85 | 4.85 | 0.72 | 0.88 | 6.85 |
| b69c349 | mobile fly | 390×844 | 31.61 | 1.19 | 13.38 | 0.65 | 1.03 | 15.82 |
| c7127aa | desktop orbit | 402×226 | 51.42 | 0.97 | 5.53 | 1.78 | 1.79 | 14.15 |
| c7127aa | desktop fly | 402×226 | 56.22 | 1.10 | 5.18 | 1.69 | 1.06 | 11.94 |
| c7127aa | mobile orbit | 199×432 | 44.99 | 0.65 | 4.90 | 1.00 | 1.45 | 10.22 |
| c7127aa | mobile fly | 199×432 | 56.19 | 0.45 | 3.84 | 0.39 | 0.44 | 4.95 |
| 20c807a | desktop orbit | 1228×691 | 60.00 | 1.91 | 6.74 | 1.35 | 1.82 | 10.75 |
| 20c807a | desktop fly | 629×353 | 60.00 | 0.94 | 9.00 | 0.57 | 0.89 | 10.94 |
| 20c807a | mobile orbit | 390×844 | 60.01 | 0.81 | 4.74 | 0.67 | 0.88 | 6.70 |
| 20c807a | mobile fly | 312×675 | 49.32 | 0.82 | 7.89 | 0.51 | 0.72 | 9.57 |

The c7127aa run missed the desktop target under contention. The final
20c807a run uses the same flight renderer. The idle cache does not run
during a continuous camera sequence. Canvas dimensions are the last
rendered size in each sample, which can vary with machine load.

The JSON output includes individual subpasses. Pass timings can overlap on
Metal. In particular e5b3a1a included earlier work in composition, so use the
GPU span for comparisons. Without timestamps the harness reports a CPU
queue fence for the frame and cannot model the GPU slowdown.

Flight raster cost rose between 57e8980 and b69c349, consistent with the
new per-chord stellar sampling. Ideal flight composition stayed close to
6 ms on desktop. Film encoding is conditional and did not run here.
The two consecutive 900 ms watchdog intervals miss sustained low frame
rates. Interactive scaling now responds to eight completed frames, retains
the physical catalogue, limits stellar subdivision and displays mean light
in reduced ideal previews. After 220 ms of inactivity the renderer returns
to full quality and holds the resulting noise realisation. Explicit linear
readbacks and capture bypass the preview. Normal display maps only small
timing records. Capture and device recovery still handle real memory limits.

A separate 512×512 ideal-camera idle check after 20c807a measured 0.24 ms
for detector composition, with zero raster, cull and volume time. Changing
the noise freeze setting restored a full render. The cache uses only the
previous GPU submission and is invalidated by offscreen rendering, resource
replacement or input. Auto-exposure and motion blur still run the full graph.
