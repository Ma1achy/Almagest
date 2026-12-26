# src

The engine. `main.ts` is the page, `headless.ts` the entry for tools that only want pictures.

| Folder | Holds |
| --- | --- |
| [`app`](app) | start-up: puts the interface on the page, then loads and starts the engine |
| [`core`](core) | camera, nested coordinate frames, random numbers and noise |
| [`session`](session) | one running engine: its state, its defaults and its frame loop |
| [`photometric`](photometric) | scenes, physics, the renderer, cameras and detectors |
| [`shaders`](shaders) | the WGSL of the renderer |
| [`universe`](universe) | the clock, and the catalogue of galaxies made from one seed |
| [`graph`](graph) | which stage of the camera each control belongs to, looks, links |
| [`ui`](ui) | the interface in the picture |
| [`controls`](controls) | keys, mouse, touch and gamepads |
| [`senses`](senses) | seeing by echoes and by laser: the laws of sound in air and at a surface, the key, the pass |
| [`measure`](measure) | time, memory and picture error, for tools |
| [`bench`](bench) | the benchmark a visitor can run |
| [`engine`](engine) | parts of the new module shape ([`docs/modules.md`](../docs/modules.md)) |
| [`small`](small) | the small world: a leaf down to an atom, a drop down to the inside of a cell ([`docs/ports/port-inner-zoom.md`](../docs/ports/port-inner-zoom.md)) |
