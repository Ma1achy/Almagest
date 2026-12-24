# Drawing frames on a cloud machine without a graphics card

Seen working on Linux x86_64, 4 cores, 15 GB, on 23 Dec 2026.

- Use the installed Chromium through Playwright's `executablePath` (/opt/pw-browsers/chromium), not a new download.
- Flags: `--enable-unsafe-webgpu --ignore-gpu-blocklist --disable-gpu-watchdog --enable-features=Vulkan --use-webgpu-adapter=swiftshader --use-angle=swiftshader --use-vulkan=swiftshader`.
- In a working copy only, raise the 15000 ms start-up deadline in `connect()` (src/photometric/gpu/context.ts) to 900000.
- Serve with `buildAndServe()` (tools/perf/lib.mjs), open `headless.html`, wait for `window.__galaxySession`, wait until `telemetry().dustAccumulating` is false.
- 256 x 256: 50 s for the first frame (compiling), then 5 to 10 s a frame, 2 to 3 minutes for a settled view. Up to 4.4 GB of memory.
- A small `readback` with the full frame's `pixelScaleArcsec` gives a centre crop at full geometry: 200 x 199 takes about 100 s.
- One browser at a time.
