# What happens when the graphics go wrong

The rule: **only the browser's own `device.lost` is a loss.** Everything else happens on a healthy device, which is kept. WebKit gives a page no second device once it had one, so throwing one away ourselves forced a reload.

Code: `engine/gpu/faults.ts` (our own errors), `engine/gpu/context.ts` (what follows from each kind), `engine/gpu/last-picture.ts` (what is shown meanwhile), `engine/gpu/recovery.ts` (what outlives the page). Tests: `tests/unit/graphics-errors.test.ts`, on a device that refuses commands as the standard says.

## Every road

"Before" is the state up to a730ed58d. There, each of the first eleven rows ended in `fail()`, `release()`, `device.destroy()` and a full new start: adapter, device, all pipelines, all bakes. The fourth in a row, or the same exception twice, stopped the viewer for good.

| Cause | Before | Now |
|---|---|---|
| A pass is refused (validation, internal) | device destroyed | The frame is missing. The next frames send each pass alone in its own error scopes, so the next refusal names its pass and costs only that. Twice: the pass is left out until the scene or a setting changes, then gets one more try |
| An uncaptured error from work beside the frame (maps, stores) | device destroyed | said once in the console; careful frames follow |
| An exception in a pass | device destroyed; the second time the viewer stopped | the frame is given up before it touches the canvas; the second time the pass is left out |
| An exception in a frame outside every pass | the same | twice: drawing stops for this view, with a sentence and a button. Another view or setting is tried, at most twice a second |
| A failed readback map | device destroyed | the reader gets the error, nothing else happens |
| A refused readback | device destroyed | the reader gets an error in place of old contents; what the work was to leave behind is made again |
| Out of memory (scope, uncaptured, or a failed array) | device destroyed, one quality tier down for the page's life | caches go in a fixed order, one step an error: pages and copies of the dust march, film preview, dark matter view, earlier scenes, transfer plans; ground pages but one layer; film planes. Then all resources again on the same device, one tier down, at most two |
| More memory held than meant for the machine (three quarters of `memory-budget.ts`: 3 GB on a desktop, 1.1 GB on a phone) | nothing watched it | the same steps, one a frame, before anything is refused; quality stays |
| A refused sort pipeline | device destroyed | resources again on the same device with smaller sort groups |
| HDR canvas or display pipeline refused | device destroyed | SDR from the next frame |
| The resources cannot be made (exception, a table that does not load) | device destroyed | again on the same device up to three times, then a sentence and a button |
| Making the resources takes more than 15 s | "connection timed out", device destroyed, three more tries, then "Graphics unavailable" | the clock covers only the browser's answer. After 15 s the page goes on and says that it waits; it does not ask twice, and takes a device that comes late. After 60 s there is a button |
| No adapter, or no device, at the start | four tries, then a button | unchanged |
| `device.lost`, unexplained | new device; one tier down for the page's life; area divided by 2.25 and stored without a date, in fact for every later build too, since the build's name was the package version | new device, last picture on screen, scene, camera and settings untouched. Area divided by 2.25 (never under 960 x 600), for three days, whatever the build; one tier down (fewer pixels, and of the stars found for the view the 14,000 brightest; the galaxy itself stays the same); submissions of 40 ms for as long as the smaller area. After ten minutes of good drawing one level is given back, and with the last the full size, but only while the tab is hidden or when another scene comes, on the same device and without new resources; if a loss follows within ten more minutes the page stays down. None of these when an error of ours came less than 10 s before, or the tab was hidden. The new device is asked for after 3 s. See "Two losses" |
| `device.lost`, reason "destroyed" (a test, a tool) | new device | the same, nothing learned |
| The browser refuses a new adapter | up to three reloads in five minutes | in WebKit and Firefox after the third refusal one reload in ten minutes, with the view and the picture kept, then a sentence and a Reload button. In Chromium no reload, which would not help: a sentence and a button |
| `memorypressure` event | as out of memory | as out of memory |
| The viewer closes | device destroyed | unchanged |

### Two losses

Chromium gives a host no adapter for two minutes after two deaths of its graphics process within two minutes. `location.reload()` does not lift that; its own reload button and the address bar do. After three deaths it draws without the graphics card until it is started again.

- After two losses within two minutes nothing is asked for until 125 s after the first. A line on the screen counts down (`EngineNews.seconds`).
- The count of attempts begins anew after 30 s of drawing with the march in the picture, or when the last loss is ten minutes old. The fourth loss, or refusal, in one count stops with a button.
- Each loss is kept (`engine/gpu/losses.ts`, local storage, the last five): time, reason, message, build, canvas, tier, memory held, the last submission with its passes, what kind of scene, whether the passes were joined. The report has them, also after a reload, and there is a "Copy report" key while a fault is on the screen.
- A living planet, a black hole, a film or dark matter that was on the screen at two losses within ten minutes is left out, on the next page too. Both are then drawn as they are while their shader is still being made: the planet plain, the hole as a black ball without its disc. Choosing the place or the film again, or switching the part off and on, brings it back.

### A pass that is left out

Every pass says in its declaration what the picture is without it (`without`, `engine/gpu/pass-graph.ts`):

- `less`: still true, without what the pass adds (far wings, things on the ground, their shadows, stars taken out of the raster).
- a stand-in that writes the same resources truly: for the telescope the same light without the blur, copied without a shader, so the exposure is read from real light; for a look the plain development.
- `none`: no true picture. Nothing is drawn, the last whole picture stays, and the page says that the view cannot be drawn in full.

A refusal arrives after the frame has been sent, so the passes behind the refused one have drawn from what an earlier frame left. The last whole picture therefore covers the screen at every refusal, also of a pass sent alone; without a kept one the screen goes dark. This was the white screen in Safari: its compiler refused a shader of the telescope, and the frames that found the pass out metered and showed an empty image.

A telescope shader that cannot be made is known before it is used: the stand-in takes its place without a refused frame. Reports keep both ends of what a compiler says (`engine/gpu/last-words.ts`), since WebKit puts the shader first and the error last, and repeat it where the device later only calls the pipeline invalid.

A frame refused as a whole takes with it what later frames count on: spawned packets, bricks, maps, sums. `RenderResources.forget()` has all of it made again.

## For an interface

One window event, `almagest:engine`, sent when the state or its sentence changes. `detail` is `EngineNews` (`engine/gpu/context.ts`): `state` is `starting`, `running`, `recovering` or `stopped`; `text` is a short sentence, empty while running; `act` and `label` are there when only a click can help, `seconds` while it waits before it asks for a device again, `note` for a line in passing. `renderer.gpu.engine` holds the latest for listeners that come later.

## In normal running

A frame goes in as many submissions as the budget asks for (`engine/gpu/submit-budget.ts`). A piece that holds one pass is finished and sent in an error scope of its own (`engine/gpu/pieces.ts`), so its refusal names the pass; the whole frame counts as missing even so, and the clock learns nothing from it. The pieces after a refused one still run: until the browser reports the refusal, and the last picture covers the canvas, that frame can be seen without the pass. A frame in one submission has no scope a pass. New is a copy of the finished picture, at most 1600 pixels wide, when the view has settled or every 8 s while it changes; it goes with the frame's own commands and is read back without waiting.

## Other machines

Read from the code, not tried on one: a PC with an RTX 2080 SUPER (8 GB of its own, Chrome on Direct3D 12).

- **Asked of the device:** nothing beyond the standard's own minimum but larger buffers where the adapter has them (at most 256 MB, bindings 128 MB). Two optional features, `timestamp-query` and `float32-blendable`; the engine draws without either. No half floats in shaders (`f16`), no subgroups, no filtering of 32-bit textures.
- **Time limit of the driver.** Windows resets it after about 2 s in one piece of work. The march is cut from the first frame on by an assumed cost (that of a phone) to 120 ms, and the passes round it go one to a submission until eight frames were quick. That counts for one scene, size and set of passes: with another (the first frame with a planet, say) they go alone again, and a living planet's trace goes strip by strip. Not divided further, so without a proven most: a very crowded tile in the raster, the whole telescope transform, dark matter columns that cover the picture (`docs/gpu-work.json`).
- **First compile** is slower there than on a Mac. It runs in the background; what is still made on the spot is listed in `docs/start.md`.
- **Timestamps** come in steps of 100 microseconds in Chrome. They only refine the estimate; a pass timed as 0 is ignored.
- **Not checked:** differences in rounding and in what a shader makes of infinities, colours on that screen, and any speed. `?record` gives a file with the machine's limits, frame times and errors.
