# What the page waits for

Pipelines are made in the background, two at a time (`gpu/pipelines.ts`), in this order. Before, about thirty were asked for at once and at once needed, and an empty submission on an M3 Pro waited 7.5 s behind them.

| When | What | Until then |
|---|---|---|
| Before the first picture | two colour tables from the network; the noise volume; tiles, sort, raster, exposure, sky, display; star spectra and star map; the look and the camera of the page; a quick version of the galaxy, made in a worker beside the full one | the last picture of this tab, or black |
| Right after it | the march with its kernels, then starlight, nebulae, shells, bricks, gas maps; then the scene is built | stars and sky without dust and diffuse light |
| When a camera could use them | pages of the dust march | every camera marches |
| With the first star system | body trace; the layer in front of it | the galaxy without the system, then the system without gas in front |
| After the first whole picture, one by one | parts of real telescopes, film cameras | the picture before stays on screen until the frame's shaders are there |
| At first use, on the spot | readback, filter layers, dark matter, other transform sizes, HDR display | that frame waits |

A galaxy takes 6 to 9 s of processor time, all of it in a worker. The page's own thread makes one only when there is no worker, or when the worker has failed or not answered for 60 s. What the page has to work out itself when the galaxy arrives (regions of ionised gas, the map of young stars) is cut into slices of 8 ms (`slices.ts`), so input and drawing go on between them.

Shaders belong to the device, not to the scene: a new galaxy uses those of the one before.

A still, finished view is looked at once a second. While a scene is being built and nothing else changes, the picture is not drawn again; the end of the build asks for it.

`?record` or `?record=90` writes down that many seconds of use (frame times, errors, what was left out, limits and features of the machine) and offers a file. Nothing is sent.
