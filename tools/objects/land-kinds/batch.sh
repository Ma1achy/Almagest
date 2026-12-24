#!/bin/sh
# Every picture at full size, one after another: sh batch.sh outdir [draw.ts options]
o=$1; shift
L="spring-ground spring-air spring-pool spring-mats terraces-white terraces-hot terraces-close geyser mud-pots fumaroles limestone-pavement tepui tidal-flat string-bog cenote mud-volcanoes dry-valley stone-circles kettle-moraine column-coast chalk-coast slot-canyon inselbergs toadstools tafoni star-dunes fairy-circles salt-flat desert-pavement painted-hills gypsum-dunes w-europa-ridges w-enceladus-stripes w-io-sulphur w-titan-ground w-titan-valleys w-triton-cantaloupe w-pluto-cells w-pluto-blades w-venus-tessera w-venus-domes w-mars-polar w-mars-spiders w-mars-chaos biomes-wet-side biomes-dry-side biomes-red-star"
for m in granite basalt sandstone limestone slate chalk obsidian red-soil clay salt gravel dune-sand glacier-ice snow old-snow sulphur-ground; do L="$L m-$m-low m-$m-high"; done
node draw.ts $(echo $L | tr ' ' ,) --out "$o" "$@"
