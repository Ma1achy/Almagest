# Shapes of galaxies from cloud/galaxy-real

The ordinary galaxies of the old branch (dbacd921d), in the later laws of a galaxy (`generator: 'measured'`, src/photometric/generator/index.ts). The accepted look keeps its own.

| What | Where it is now | Beside the old branch |
|---|---|---|
| Star disc, patches of its light, bar with a lens inside, heights of the layers, shear | physics/stellar-disc.ts, stellar-bar.ts, stellar-layers.ts | the same tables, no difference |
| Gas map: two unlike arms, spurs, lanes of a bar | physics/gas/arm-state.ts, profiles.ts, disc-structure.ts; gas-maps.wgsl | 1.3 to 1.8 % rms, from the laws under "Later laws" |
| Groups of young stars, in nests | physics/young-stars.ts | 75 101 groups in the barred spiral, 74 888 then |
| Regions stand at the youngest groups of a nest | procedural.ts bornInNests | today's maker of regions, the old places |
| Dust: sheets and threads, each octave with the shear of its own turnover | physics/dust/gamer.ts GAMER_LANES; dust-field.wgsl dust_lanes; physics/data/gamer-lut-lanes.r16f | the old table, byte for byte |

New since: threads that a pixel cannot show come in while a picture rests, with the mean light they had (dust-field.wgsl dust_ray, dust_mean; tests/unit/dust-threads-light.test.ts).

## Later laws, kept on purpose

These differ from the old branch, and are not to be set back to it. The old values are older, not better.

| Law | Old branch | Now | Why |
|---|---|---|---|
| Dust lifted off the disc: share, height, most at a high star formation rate | .03, 1.44 kpc, 1.7 times | .04, 1.6 kpc, 2 times | The old numbers came from a galaxy that is held out and may not be fitted to. Now the Milky Way's: Marasco & Fraternali 2011, arXiv:1010.3563. 4ab870d7e |
| Metals of the stars of the thin and the thick disc | one value a galaxy | fall with radius (discMetals, thickMetals) | Bland-Hawthorn & Gerhard 2016. Colours of the disc differ by up to 16 % from the old branch; that this law is the cause is likely, not shown by itself. a53f4f1a8 |
| Height of the light of the diffuse ionised gas | 1 kpc | .35 kpc | Light goes as density squared: 1 kpc is the height of the electrons, not of their light. Hill et al. 2014. e5c2e772f |

One fault of the old branch was not copied: it read the layers of the stars at .6 of their radius.

## Not over yet

The other pictures of that branch (flocculent, elliptical, lenticular, the turning clip, the bands from ultraviolet to 21 cm) have not been drawn beside the old ones. Ordinary galaxies still open with the accepted look.
