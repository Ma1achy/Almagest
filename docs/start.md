# What the page waits for

Pipelines are made in the background, two at a time (`engine/gpu/pipelines.ts`), in this order. Before, about thirty were asked for at once and at once needed, and an empty submission on an M3 Pro waited 7.5 s behind them.

| When | What | Until then |
|---|---|---|
| Before the first picture | two colour tables from the network; the noise volume; tiles, sort, raster, exposure, sky, display; star spectra and star map; the look and the camera of the page; a quick version of the galaxy, made in a worker beside the full one | the last picture of this tab, or black |
| Right after it | the march with its kernels, then starlight, nebulae, shells, bricks, gas maps; then the scene is built | stars and sky without dust and diffuse light |
| When a camera could use them | pages of the dust march | every camera marches |
| With the first star system | body trace; the layer in front of it | the galaxy without the system, then the system without gas in front |
| After the first whole picture, one by one | parts of real telescopes, film cameras | the picture before stays on screen until the frame's shaders are there |
| At first use, on the spot | readback, filter layers, dark matter, other transform sizes, HDR display | that frame waits |

A galaxy takes 6 to 9 s of processor time, all of it in a worker. The page's own thread makes one only when there is no worker, or when the worker has failed or not answered for 60 s. What the page has to work out itself when the galaxy arrives (regions of ionised gas, the map of young stars) is cut into slices of 8 ms (`slices.ts`), so input and drawing go on between them.

The script itself is part of the wait. Two tables were most of it: the gas response of spiral arms (11 MB of text, in the page and in three workers) is packed to 2.8 MB (`makers/galaxy/physics/gas/arm-table.ts`), and the scattering tables of the films (4.8 MB) are fetched one by one when a film is chosen. The page's largest script went from 8.9 to 2.0 MB as sent. Look at the sizes `vite build` prints before adding data to `src`.

The first start is one screen in the page's own dark: the mark, the bar, nothing else (`#veil`, `Digicam.opening`). No control answers before it is over. It ends when the first whole picture stands: nothing accumulates, nothing is being built, no shader is pending. Then it fades once, 0.9 s, and the interface is there. A visit out of the browser's store shows the same screen, only shorter. A page that reloads itself to recover shows the last picture and no such screen.

The bar (`ui/wait.ts`) counts the bytes of the engine's files as they come (`app/files.ts`; the build writes the list and the sizes into the page, `tools/page/file-list.ts`), the share of the galaxy the worker has made, and the shaders that are there of those asked for. Each part has the share of the bar that its time had at the last visit in this browser; at a first visit the shares are estimates. Its last part is for the first whole picture coming to rest; how far that is nobody can say, so it goes by the time it took at the last visit and slows down. The bar is full only when the fade begins. It never runs back. After the first picture there is no bar any more: what is waited for later (another galaxy, a film's table, shaders, the ground of a planet) leaves the picture before on the screen, and nothing tells of it. A file that fails is asked for three times, then named, with Retry.

Shaders belong to the device, not to the scene: a new galaxy uses those of the one before.

A still, finished view is looked at once a second. While a scene is being built and nothing else changes, the picture is not drawn again; the end of the build asks for it.

`?record` or `?record=90` writes down that many seconds of use (frame times, errors, what was left out, limits and features of the machine) and offers a file. Nothing is sent.
