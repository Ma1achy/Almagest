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
| **On the page now** | the older engine: galaxies, stars, dust, telescopes and film, planets by name |
| **In the new engine, drawn plainly** | one endless universe from the web of galaxies down to the ground of a world, without cuts; title, making a universe |
| **Next** | light, gas, air and water on the new engine; life, peoples and ships on generated worlds; saves |

## Layout

| | |
| --- | --- |
| [`src`](src) | the engine and the page; [`AGENTS.md`](AGENTS.md) says what each folder holds |
| [`tests`](tests), [`tools`](tools) | tests, and tools for measuring, checking and offline studies |
| [`data`](data) | measured tables with their sources |
| [`site`](site), [`docs/readme`](docs/readme) | the front page, and the images of this readme |
| [`assets/drawings`](assets/drawings) | scanned pen marks |

## Building

You need Node 22 and a browser with WebGPU.

```sh
npm ci
npm run dev
```

## History

Almagest started inside [Rosse](https://github.com/Ma1achy/Rosse), an engine that draws galaxies from scanned pen marks, and keeps its commit history. Rosse itself stays in its own repository; its scanned drawings are kept here in `assets/drawings` for the ink and chalk modes.

The name comes from Ptolemy's *Almagest*. The path in the title is one of his epicycles.

## Credits

Built by Malachy. No licence has been chosen yet, so all rights are reserved ([`LICENSE`](LICENSE)). Third-party data keeps its own terms: stellar spectra use a modified subset of the [MaStar population models](https://doi.org/10.5281/zenodo.14807332) by Claudia Maraston et al. (2025), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Galaxy votes come from [Galaxy Zoo 2](https://data.galaxyzoo.org/), and reference images from SDSS. The light of the Moon's soils and rock was measured on returned samples and comes from the [RELAB Spectral Library](https://doi.org/10.17189/1519032) (Milliken, 2020) in NASA's Planetary Data System. Other sources are named beside the data that uses them.

Small finds, the little system, its engineers and the world 4546B greet other people's work, in our own forms: Bertrand Russell, Is There a God? (1952); W. B. Klemperer, rosettes of bodies (1962); Larry Niven, Ringworld (1970); Giovanni Schiaparelli and Percival Lowell, the lines of Mars (1877 to 1908); Douglas Trumbull, Silent Running (1972); Freeman Dyson, trees on comets; Antoine de Saint-Exupéry, The Little Prince (1943); Isaac Newton, the cannon on the mountain (1728); Jerome Bixby, The Holes Around Mars (1954); Nick Park, A Grand Day Out (1989); Italo Calvino, The Distance of the Moon (1965); Lucian of Samosata, A True Story (2nd century); George Lucas, Star Wars (1977); Arthur C. Clarke and Stanley Kubrick, 2001: A Space Odyssey (1968); H. G. Wells, The Time Machine (1895); Douglas Adams, The Hitchhiker's Guide to the Galaxy (from 1978); Gene Roddenberry, Star Trek (1966); Frank Herbert, Dune (1965); Tomohiro Nishikado, Space Invaders (1978); Jonathan Swift, Gulliver's Travels (1726); Galileo Galilei, the leaning tower; David Scott, the hammer and the feather, Apollo 15 (1971); Andrew Stanton, WALL-E (2008); Andy Weir, The Martian (2011); Jorge Luis Borges, The Library of Babel (1941); Enrico Fermi, the question at lunch (1950); Ursula K. Le Guin, The Left Hand of Darkness (1969); Steven Moffat, Doctor Who: Blink (2007); the sailing stones of Racetrack Playa; Ursula K. Le Guin, The Dispossessed (1974); Tunguska (1908); William Blake, Auguries of Innocence (about 1803); Barry Sonnenfeld, Men in Black (1997); John Conway, the Game of Life (1970); Alan Turing, the machine (1936); Tibor Radó, the busy beaver (1962); Steven Lisberger, Tron (1982); James Blish, Surface Tension (1952); Terry Pratchett, Discworld (from 1983); Squad, Kerbal Space Program (2015); Unknown Worlds, Subnautica (2018).

<p>
<img src="docs/readme/footer.jpg" alt="A galaxy seen edge-on, a dark lane of dust across its bright centre." width="100%">
</p>

<p align="right">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/signature-dark.svg">
  <img src="docs/readme/signature-light.svg" alt="-M '26" height="34">
</picture>
</p>
