# Timing the nebulae on a real graphics card

The cloud machines these shaders were written on have no graphics card, so there the cost is known only as counts of map reads. This times the renderer's own march code on yours.

1. Node 22 or later, and `npm ci` once in `photoreal/`.
2. In `photoreal/`: `node tools/variety/bench.mjs`
3. Open the address it prints in Chrome or Edge 121 or later (Safari 26 works, by wall clock if it lacks timestamp queries). Keep the tab in front, the laptop on mains power and other heavy programs closed. It takes about a minute.
4. The table appears on the page and in the terminal.

Chrome rounds the card's clock to 0.1 ms unless it is started with `--enable-dawn-features=allow_unsafe_apis` or `chrome://flags/#enable-webgpu-developer-features` is on. The 300 pixel case needs that.

| Case, at 3024 x 1890 (1512 x 945 rays, as the renderer marches at half size) | Target |
|---|---|
| A remnant filling the view | 3 ms |
| A remnant 300 pixels wide | 0.1 ms |
| Thirty small remnants, 80 pixels wide each | none set |
| A planetary nebula filling the view | 3 ms |

"ms for the object" is the frame less the same frame looking away. The rays here cross nothing else: no dust, no tree, one span cut in two. The first frames warm the card up and are left out. `?frames=1000` after the address steadies the numbers.
