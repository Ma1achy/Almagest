<p>
<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/readme/title-dark.png">
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/title-light.png">
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/title-dark.webp">
  <img src="docs/readme/title-light.webp" alt="Almagest. Procedural Universe. Beside the name a planet runs along a looping path, a small circle carried round a large one, and leaves a trail in the colours of the rainbow." width="100%">
</picture>
</p>
<p align="center">
<img src="docs/readme/hero.jpg" alt="One barred spiral galaxy cut into five wedges, each in a different light: blue young stars in ultraviolet, streaming hydrogen in radio, glowing rings of warm dust in far infrared, the smooth bar of old stars in infrared, and pink nebulae along the arms in visible light." width="100%">
</p>

---

Almagest is a procedural, physically based universe that runs in the browser. It covers clusters of galaxies, single galaxies, nebulae, stars, black holes, planets and their surfaces, in every wavelength from radio to gamma rays. It uses no imported models or photo textures.

**Page: [ma1achy.github.io/Almagest](https://ma1achy.github.io/Almagest/)** (the engine needs WebGPU and a fast GPU)

The image above is one barred spiral in five bands.

<p>
<img src="docs/readme/plate-hole.jpg" alt="A black hole behind its glowing disc, the far side of the disc bent up and over the shadow." width="24.3%">
<img src="docs/readme/plate-rings.jpg" alt="A ringed giant planet, its shadow lying across the rings." width="24.3%">
<img src="docs/readme/plate-nebula.jpg" alt="The shell of a dying star." width="24.3%">
<img src="docs/readme/plate-spiral.jpg" alt="A spiral galaxy seen from above, blue clusters strung along its arms." width="24.3%">
</p>
<p>
<img src="docs/readme/plate-lake.jpg" alt="A clear mountain lake under limestone walls." width="32.6%">
<img src="docs/readme/plate-mangrove.jpg" alt="Mangroves standing on arched roots in still water." width="32.6%">
<img src="docs/readme/plate-reef.jpg" alt="A coral reef falling away into blue water." width="32.6%">
</p>

*These images are from the offline reference renderers, not the live engine. See [Status](#status).*

## How it works

**One scene.** Galaxies, nebulae, stars and planets share one universe, built from nested frames that each keep their own origin, so centimetres and billions of light years keep their precision in the same scene. A single octree picks the level of detail from size on screen.

**Spectra.** Objects have physical properties, not colours: stars have temperatures, gas has emission lines and opacity, warm surfaces emit as black bodies. Wavelengths are mapped to red, green and blue at the end, using a survey's recipe or your own.

**Volumes.** Gas, dust and unresolved starlight are integrated along each ray in one front-to-back march, with absorption, scattering and emission. Resolved stars are drawn as points and dimmed by the dust in front of them.

**Camera.** The light then passes through a model of a telescope, detector, lens or film: point spread, noise, grain and response curve.

**Procedural generation.** Features come from the conditions that produce them. Star clusters form in dense gas and ionise it, rivers erode the land, and plants grow where the climate allows. Where a full simulation is too expensive, a fit to measurements or published simulations is used.

## Features

<table>
<tr><td><b>Galaxies</b></td><td><i>Spirals, barred spirals, ellipticals and mergers, many in one scene, with volumetric dust.</i></td></tr>
<tr><td><b>Wavelengths</b></td><td><i>Radio to gamma rays, with real instruments and surveys, and custom filters.</i></td></tr>
<tr><td><b>Nebulae</b></td><td><i>Gas ionised and shaped by its stars, with hydrogen, oxygen and sulphur emission lines.</i></td></tr>
<tr><td><b>Black holes</b></td><td><i>Volumetric accretion discs with black-body colours, Doppler shift and gravitational lensing.</i></td></tr>
<tr><td><b>Planets</b></td><td><i>Star systems on Kepler orbits, with terrain, water, atmospheres, weather and life, from orbit to the ground.</i></td></tr>
<tr><td><b>Camera</b></td><td><i>Telescope, detector, lens and film models.</i></td></tr>
<tr><td><b>Ink and chalk</b></td><td><i>The same scene drawn with scanned pen marks.</i></td></tr>
</table>

*Not all of these are in the live engine yet.*

## Status

Pre-alpha. Separate pieces of work are being merged into one engine. Expect bugs, missing features and low frame rates.

| | |
| --- | --- |
| **In the engine** | many galaxies in one scene; stars, dust and gas; light from radio to gamma rays; telescopes, detectors and film |
| **Being merged** | nebulae; a first planet with a moon and two suns; black hole discs |
| **Next** | water, air and clouds; plants and animals; star systems; ink and chalk; a new interface |

## Layout

| | |
| --- | --- |
| [`src`](src) | the engine's source; shaders are in `src/shaders` |
| [`tests`](tests), [`tools`](tools) | tests, and tools for measuring, checking and offline studies; [checks without a graphics chip](tools/README.md) |
| [`data`](data), [`docs`](docs) | measured tables with their sources, and documentation |
| [`site`](site) | the front page |
| [`docs/readme`](docs/readme) | images of this readme |
| [`assets/drawings`](assets/drawings) | scanned pen marks |

## Building

You need Node 22 and a browser with WebGPU.

```sh
npm ci
npm run dev
```

The engine is documented in [`docs/engine.md`](docs/engine.md).

## History

Almagest started inside [Rosse](https://github.com/Ma1achy/Rosse), an engine that draws galaxies from scanned pen marks, and keeps its commit history. Rosse itself stays in its own repository; its scanned drawings are kept here in `assets/drawings` for the ink and chalk modes.

The name comes from Ptolemy's *Almagest*. The path in the title is one of his epicycles.

## Credits

Built by Malachy. No licence has been chosen yet, so all rights are reserved ([`LICENSE`](LICENSE)). Third-party data keeps its own terms: stellar spectra use a modified subset of the [MaStar population models](https://doi.org/10.5281/zenodo.14807332) by Claudia Maraston et al. (2025), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Galaxy votes come from [Galaxy Zoo 2](https://data.galaxyzoo.org/), and reference images from SDSS. Astrophage, Taumoeba and the Petrova line come from *Project Hail Mary*, the novel by Andy Weir and its film. Other sources are named beside the data that uses them.

<p>
<img src="docs/readme/footer.jpg" alt="A galaxy seen edge-on, a dark lane of dust across its bright centre." width="100%">
</p>

<p align="right">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/signature-dark.svg">
  <img src="docs/readme/signature-light.svg" alt="-M '26" height="34">
</picture>
</p>
