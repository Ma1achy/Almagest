# Graphics recovery checks

Run the normal build gates, then run `npx playwright test device-loss.spec.ts`
inside the shared GPU lock using the project harness. Use a fresh preview server
(`CI=1`) so another worktree's build cannot answer the tests. The tests use
Chrome with unsafe WebGPU enabled. They avoid crashing the shared GPU process.

For a manual check, open the viewer with `?gpuDebug` and run
`window.__gpuFault('unknown')` in the browser console. The hook is installed
only with this query parameter. Watch `window.__galaxyRenderer.generation`
and `window.__galaxyRenderer.gpu.frames` to distinguish a new connection from
a completed frame. A generation is invalidated before a new connection starts,
so generation numbers can skip.

| Argument | Expected result |
| --- | --- |
| `destroy` | Destroy the active device and restore the view |
| `unknown` | Simulate a reset through the recovery path |
| `adapter`, `limits`, `pipeline`, `canvas` | Fail all automatic attempts, then clear the fault with Retry |
| `fallback` | Exercise the fallback adapter budget |
| `oom`, `heap`, `map`, `slow` | Reduce working resolution and splat budgets while retaining requested settings |
| `hdr` | Use SDR |
| `numeric` | Replace invalid samples and report the fault |
| `worker`, `timeout` | Restart prefetch once, then generate stars on the main thread (the same generator) |
| `asset` | Exercise the corrupt scene link fallback |
| `exception`, `rejection` | Report and deduplicate global errors |

Reload between independent experiments. Pressure reductions last for the
session. The viewer can recover from an external `device.destroy()` because
the session still wants frames. For intentional shutdown call
`window.__galaxyRenderer.gpu.close()`.

The repeated-loss test emulates a high dynamic range media query and requests
ACES with HDR and Display P3. It checks the negotiated extended canvas on each
device, requires identical sampled pixels, then forces SDR and checks that P3
and the original settings survive. This checks canvas negotiation only. It
does not measure physical panel luminance.

The test counts live devices, buffers, textures and buffer
bytes using WebGPU creation, destroy and loss events. It compares sampled
display RGB values after warm-up, with detector noise frozen. These counts
measure application allocations. Browser driver pools and physical GPU memory
are outside the WebGPU API.
