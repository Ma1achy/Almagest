# Old rock worlds in the engine: what each view waits for

A world or place that takes more than about 2 s to make is opened by its name only and is not on the page's list (`LISTED`, src/photometric/body/living/scenes.ts), until it is quick.

Times are from the making of the world to the first height of its ground, measured once, 25 December 2026, on a loaded Apple M3 desk machine, with the planet kept while only the place on it changes.
On the page the slow ones are made in the ground's worker, once for a planet and place; the page's own thread does not wait, but the ground shows only when they are ready.

## src/land-makers/views.json

At once (0.7 s at most): mars-globe, moon-globe, ice-globe, lava-globe, lava-night, mars-orbit, moon-orbit, moon-mare, ice-orbit, ice-ridges, lava-orbit, mars-rampart, mars-yardangs, mars-yardangs-ground, mars-rim, mars-ground, moon-ground, ice-ground, lava-ground, lava-field, lava-air, globe-full, low-orbit, plane, io-day, io-night, io-plume, magma-day, magma-crescent, magma-night, young.

| View | Planet | Seconds | On the list |
|---|---|---|---|
| orbit-terra | terra, 1024 cells | 72.0 | no |
| orbit-rust | rust, 1024 cells | 17.8 | no |
| orbit-forge | forge, 1024 cells | 9.5 | no |
| orbit-rime | rime, 1024 cells | 18.3 | no |
| orbit-anvil | anvil, 1024 cells | 23.5 | no |
| orbit-ember | ember, 1024 cells | 25.0 | no |
| belt-100km | terra, 512 cells | 44.7 | no |
| belt-10km | terra, 512 cells | 41.8 | no |
| belt-1km | terra, 512 cells | 43.8 | no |
| canyon | terra, 512 cells | 37.5 | no |
| canyon-stand | terra, 512 cells | 47.0 | no |
| arc | terra, 512 cells | 15.4 | no |
| rift | terra, 512 cells | 30.6 | no |
| folds | terra, 512 cells | 31.4 | no |
| chain | terra, 512 cells | 29.3 | no |
| coast | terra, 512 cells | 38.7 | no |
| inselberg | terra, 512 cells | 47.6 | no |
| salt | terra, 512 cells | 27.3 | no |
| arch | terra, 512 cells | 83.2 | no |
| spring | terra, 512 cells | 153.6 | no |
| frost | terra, 512 cells | 77.5 | no |
| belt-stand | terra, 512 cells | 43.3 | no |
| ice | rime, 512 cells | 21.9 | no |
| ice-low | rime, 512 cells | 20.2 | no |
| craters | anvil, 512 cells | 13.2 | no |
| craters-stand | anvil, 512 cells | 17.8 | no |
| forge-mountain | forge, 512 cells | 8.4 | no |
| rust-shield | rust, 512 cells | 11.8 | no |

The first view of each planet has the planet's own making in its time (10 to 25 s at 512 cells).

## Places of single landforms (views-dry, -water, -fire, -kinds, -lava, -faults, -crags)

Timed once in their order; a place that stands on the same solved ground as the one before it takes less, so a short time here can hide a long one. Slow, and opened by name only:

| File | Place | Seconds |
|---|---|---|
| dry | dunes-star-ground | 99.0 |
| dry | dunes-barchan-one | 74.9 |
| dry | dunes-titan | 72.5 |
| dry | dunes-transverse-air | 48.4 |
| dry | joined-desert-ground | 44.2 |
| dry | dunes-parabolic-air | 35.3 |
| dry | slide-mars | 24.8 |
| dry | rift-air | 22.3 |
| dry | slide-earth | 19.9 |
| dry | folds-air | 18.8 |
| dry | ice-chaos | 11.5 |
| dry | cliffs-canyon | 4.0 |
| fire | fire-helens-air | 183.5 |
| fire | fire-cinder-air | 129.0 |
| fire | fire-fissure-air | 108.3 |
| fire | fire-strato-air | 98.2 |
| fire | fire-caldera-lake-air | 98.1 |
| fire | fire-shield-air | 68.7 |
| fire | fire-neck-air | 57.4 |
| fire | fire-granite-air | 56.0 |
| fire | fire-maar-air | 54.8 |
| fire | fire-eruption-air | 53.7 |
| fire | fire-island-air | 49.1 |
| fire | fire-layered-air | 43.2 |
| fire | fire-traps-air | 36.6 |
| fire | fire-tuff-air | 31.9 |
| fire | fire-chain-air | 30.2 |
| fire | fire-olympus-air | 29.8 |
| fire | fire-terraces-ground | 28.2 |
| fire | fire-hot-caldera-air | 24.0 |
| fire | fire-spine-air | 22.5 |
| fire | fire-patera-air | 19.8 |
| fire | fire-pancakes-air | 18.8 |
| fire | fire-spring-wide | 17.5 |
| fire | fire-stripes-air | 16.4 |
| fire | fire-corona-air | 15.5 |
| fire | fire-ice-mount-air | 14.5 |
| fire | fire-triton-air | 14.4 |
| fire | fire-atoll-air | 13.5 |
| fire | fire-solfatara-ground | 12.7 |
| fire | fire-caldera-lake-ground | 10.4 |
| fire | fire-tessera-air | 10.3 |
| fire | fire-causeway-ground | 9.9 |
| fire | fire-helens-ground | 9.8 |
| fire | fire-sill-air | 9.0 |
| fire | fire-smoker-ground | 8.7 |
| fire | fire-maar-ground | 8.5 |
| fire | fire-strato-ground | 8.2 |
| fire | fire-shield-summit | 6.5 |
| fire | fire-cinder-ground | 5.5 |
| fire | fire-spring-air | 5.5 |
| fire | fire-neck-ground | 4.9 |
| fire | fire-causeway-air | 3.0 |
| fire | fire-tube-air | 2.7 |
| fire | fire-geyser-ground | 2.6 |
| fire | fire-olympus-scarp | 2.2 |
| kinds | kind-w-titan-valleys | 12.4 |
| kinds | kind-toadstools | 9.8 |
| kinds | kind-painted-hills | 9.7 |
| kinds | kind-biomes-wet-side | 8.4 |
| kinds | kind-dry-valley | 6.4 |
| water | water-joined | 40.1 |
| water | water-snout | 33.3 |
| water | water-glacier | 32.5 |
| water | water-canyon | 31.1 |
| water | water-fjord | 28.2 |
| water | water-meander | 26.3 |
| water | water-falls | 25.5 |
| water | water-braid | 25.4 |
| water | water-titan | 24.8 |
| water | water-incised | 15.8 |
| water | water-terraces | 15.0 |
| water | water-badlands | 11.4 |
| water | water-fan | 11.2 |
| water | water-barrier | 7.4 |
| water | water-lagoon | 6.7 |
| water | water-marspits | 6.3 |
| water | water-frozen | 5.9 |
| water | water-till | 5.2 |
| water | water-arch | 4.8 |
| water | water-pluto | 4.3 |
| water | water-coast | 3.1 |
| water | water-atoll | 2.9 |
| water | water-delta | 2.6 |
| water | water-karst | 2.3 |
| lava | the lake 66; toes 145; the others not yet timed | |
| faults | scarp 143; the others not yet timed | |
| crags | lake 12, and 50 more until its trees and stones are laid; walls of rock 3 to 7 | |

At once, 2 s or less (110): joined-desert, ice-blades, ice-grooves, ice-cantaloupe, hollows, hoodoos, arch, yardangs-air, yardangs-ground, salt-ground, salt-air, ice-chaos-low, cliffs-mesas, cliffs-buttes, dunes-mars, dunes-transverse-ground, dunes-barchan-air, dunes-linear-air, dunes-star-air, water-travertine, water-calving, water-shelf, water-scabland, water-marspolar, fire-spring-ground, kind-m-granite-low, kind-m-granite-high, kind-m-basalt-low, kind-m-basalt-high, kind-m-sandstone-low, kind-m-sandstone-high, kind-m-limestone-low, kind-m-limestone-high, kind-m-slate-low, kind-m-slate-high, kind-m-chalk-low, kind-m-chalk-high, kind-m-obsidian-low, kind-m-obsidian-high, kind-m-red-soil-low, kind-m-red-soil-high, kind-m-clay-low, kind-m-clay-high, kind-m-salt-low, kind-m-salt-high, kind-m-gravel-low, kind-m-gravel-high, kind-m-dune-sand-low, kind-m-dune-sand-high, kind-m-glacier-ice-low, kind-m-glacier-ice-high, kind-m-snow-low, kind-m-snow-high, kind-m-old-snow-low, kind-m-old-snow-high, kind-m-sulphur-ground-low, kind-m-sulphur-ground-high, kind-spring-ground, kind-spring-air, kind-spring-pool, kind-spring-mats, kind-terraces-white, kind-terraces-close, kind-terraces-hot, kind-geyser, kind-mud-pots, kind-fumaroles, kind-slot-canyon, kind-inselbergs, kind-tafoni, kind-star-dunes, kind-fairy-circles, kind-salt-flat, kind-desert-pavement, kind-gypsum-dunes, kind-limestone-pavement, kind-tepui, kind-string-bog, kind-cenote, kind-mud-volcanoes, kind-stone-circles, kind-kettle-moraine, kind-column-coast, kind-chalk-coast, kind-tidal-flat, kind-w-europa-ridges, kind-w-enceladus-stripes, kind-w-io-sulphur, kind-w-titan-ground, kind-w-triton-cantaloupe, kind-w-pluto-cells, kind-w-pluto-blades, kind-w-venus-tessera, kind-w-venus-domes, kind-w-mars-polar, kind-w-mars-spiders, kind-w-mars-chaos, kind-biomes-dry-side, kind-biomes-red-star, rock-causeway-near, rock-causeway-high, rock-granite, rock-granite-high, rock-granite-two-suns, rock-sandstone, rock-scree, rock-wet-dry, rock-ice-cave, rock-lake-still, rock-lake-ripple.

Gas and ash over a place are made apart, in a worker of their own, and come in when ready: patera 33 s, stripes 18, triton 11, eruption 104 (20 MB), hot caldera 101, geyser 21, solfatara 45.
