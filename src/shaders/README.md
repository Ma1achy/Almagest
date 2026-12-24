# shaders

The WGSL of the renderer, all under `photometric`. Folders match those of [`src/photometric`](../photometric): `body`, `drawn`, `planet`, `volume`; `sky-and-lensing` holds the parts of the last scene passes, from lensing to display. `generated` is made by tools.

A line `// #import name.wgsl` takes in another file. `npm run validate:wgsl` checks the syntax and reserved words; `node tools/compile-wgsl.mjs` compiles every pass in a browser.
