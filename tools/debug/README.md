# Looking into a frame without a screen

One frame is *taken* once, in the real engine, and then read as often as wanted, with no graphics at all.

| Question | Command |
|---|---|
| Take a frame of any page | `SOFT=1 node tools/debug/take.mjs OUT job.json` (without `SOFT=1`: the real chip, by the rules of `tools/gpu-safe`) |
| Take a frame of a place | a job with `look` for `tools/body/capture.mjs`; it lies in `OUT/id-look` |
| Which passes ran, in order, how large, how long | `node tools/debug/look.mjs frame DIR [--binds]` |
| What is drawn at part size, and who enlarges it | `look.mjs graph DIR` |
| Numbers of a buffer or texture after a pass | `look.mjs dump DIR WHAT [STEP] [--at x,y] [--rows 0,20] [--png FILE]` |
| Where do bad numbers begin | `look.mjs check DIR`; inside one shader `run.mjs DIR STEP --bad number` |
| Dark holes, and the pass where one begins | `look.mjs holes DIR`, then `look.mjs follow DIR X,Y` |
| How wide a star is after each pass | `look.mjs spot DIR X,Y` |
| What differs between two takes | `look.mjs compare A B [--png FOLDER]` |
| Jobs to begin with | `tools/debug/jobs/` |
| One shader alone, one pixel, line by line | `node tools/debug/run.mjs DIR STEP --at x,y --trace f,g --say 'expression @ text of a line'` |
| The same with no browser: the interpreter | add `--cpu 1` to `--at` |
| Try a cure on the same inputs | `run.mjs DIR STEP --with changed.wgsl` |

What to copy is said when the frame is taken (`look` in the job; every name is a pattern, letters of any case):
`check` copies every output and the first reading of every input; `dump: [{ what, step?, before? }]` one thing by label or variable name;
`after: [steps]` all outputs of a step; `pack: [steps]` all it needs to run alone, `packs` at most so many (1); `most` megabytes in all (512).
`draw` in a job says what makes the frame: `nudge` moves the camera by a hair, `readback:scene` (or `optics`) draws without a canvas.

What to know:

- During a take every dispatch has a pass of its own, so the state between two can be copied. The order stays, the time does not.
- Stamps come from the chip where the browser has them; under the guard its own list of dearest pieces is shown instead.
- What could not be copied is always named: over the limit, several samples, a depth format without a copy.
- `pack_light` turns not-a-number and infinite light into "none" without a word: `check` cannot see them after it. `run.mjs --bad` can.
- Under the guard a march is cut and drawn later. Its bindings are those of the time before; the first take after a start does not know them.
- A step alone runs in SwiftShader: rounding differs from a chip's. Without `--at` it says by how much its outputs differ from the take's.
- The interpreter (`--cpu`) reckons in doubles and is slow; views of part of a texture may not hold there. If it and SwiftShader disagree, look twice.
- `run.mjs` cannot fill depth textures, and draws one draw of a render step.
- `tools/debug/self-test.mjs` runs the whole chain on a small picture with planted faults.
