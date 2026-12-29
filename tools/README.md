# Checks without a graphics chip

These run the shaders' own text on the processor, one thread. They show what a formula does; how a picture looks and what it costs only the chip can say.

| Tool | What it does |
|---|---|
| `node tools/kinds/naga.mjs` | Reads every joined shader text with the `naga` program and names the first fault of each |
| `python3 tools/living/march.py OUT view.json X Y W H` | The clouds of a living planet: every ray that a piece of a picture at rest is made of, from the engine's own tables. Says how far the rays of one pixel lie apart, and ends with 1 where a sky would show its blocks |
| `python3 tools/hole/draw.py OUT WIDTH ABOVE DISTANCE FOV_HIGH 1` | A black hole with its disc: light and distance of every pixel, to compare two versions bit by bit |

The two that draw need `clang++` and Python with numpy. `transport-split/wgsl2cpp.py` turns the shader text into C++ and `transport-split/rt.hpp` stands in for textures and samplers; a third such tool starts from `living/dump.ts`, a device that only writes down what the engine sends.

To find a pattern in a picture: draw the same piece, put one suspected line back or out at a time, and compare the numbers. The scales in thin cloud were found this way (`docs/ports/port-living-planet.md`).
