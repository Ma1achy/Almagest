# Almagest

A universe you can explore in the browser: from clusters of galaxies down to a galaxy, a nebula, a star and its planets, and the ground under your feet, in every kind of light from radio to gamma rays. Everything is generated from numbers and physics. No imported models, scans or photo textures.

The name is Ptolemy's: his Almagest was the book of the whole known sky.

| | |
|---|---|
| ![A barred spiral galaxy](docs/almagest/galaxy.jpg) | ![A black hole with a glowing disc](docs/almagest/black-hole.jpg) |
| ![A mountain lake](docs/almagest/lake.jpg) | ![A mangrove](docs/almagest/mangrove.jpg) |

These pictures were drawn by the project's own generators and slow reference renderers. They are what the live engine is being built to show, not screenshots of it.

## Where it stands

Pre-alpha. Many separate pieces of work are being joined into one engine, one at a time.

- **In the engine:** many galaxies in one scene, stars, dust and gas marched as volumes, light from radio to gamma rays, telescope, camera and film models.
- **Being joined now:** nebulae shaped by their stars, a first planet with a moon and two suns, black hole discs.
- **Next:** water, air and clouds, plants and animals, star systems with real orbits, and hand-drawn ink and chalk as a way of drawing the same scene.

Expect faults, missing pieces and slow frames. How the pieces fit together is described in `photoreal/README.md`.

## Run it

You need Node 22 and a browser with WebGPU.

```sh
cd photoreal
npm ci
npm run dev
```

## History

Almagest grew out of [Rosse](https://github.com/Ma1achy/Rosse), a galaxy engine drawn entirely with real pen marks. The commit history comes from there. The files of that first engine are still in the root of this repository until its drawing style has been carried over; the finished first engine and its picture tests stay in Rosse.

## Licence and credits

No licence has been chosen yet, so all rights are reserved (see `LICENSE`). Third-party data keeps its own terms: stellar spectra use a modified subset of the [MaStar population models](https://doi.org/10.5281/zenodo.14807332) by Claudia Maraston et al. (2025), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); galaxy votes come from Galaxy Zoo 2, and reference images from SDSS. Other sources are named beside the data that uses them.
