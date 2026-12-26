# Stars and what is left of them, in the engine

Ported from `cloud/compact-look-4` (with `-2`, `-3`), `cloud/stars-look-3` (with `stars-look`, `stars-close`) and `cloud/disc-volume-3`. Each kind opens by the id in the first column. "Held" says how it was compared with the old program; **nothing here has been judged on a graphics card yet**.

"By pixel": the shader's own text, run on the processor at the study's camera, beside the study's raw light. "By place": its functions at thousands of random places beside the study's own functions.

| Opens as | What it is | Code | Held |
|---|---|---|---|
| `pulsar-caps`, `-crescent`, `-young`, `-eye`, `neutron-star-fast` | neutron star: bent light, heated caps | `kinds/star/neutron.ts` | by pixel, light within .01 % |
| `magnetar-flare`, `-near` | plasma on closed field lines | the same | by pixel, alike .9996; hardest band 2.8 % fainter: the study rounds the middles of its bands (5, 17, 50 keV) |
| `neutron-star-crust`, `-near`, `neutron-star-glitch` | crust with buried poles, heat of a slip | `kinds/star/crust.ts` | statistics only: its poles are drawn from the seed |
| `pulsar-wind` | closed lines and the wavy sheet round the light cylinder | `kinds/star/shaders/pulsar-wind.wgsl` | by place, .04 % |
| `pulsar-nebula-glow`, `-xray` | glow of the wind inside the one net of threads | `engine/study/net.ts` | the glow by place, .01 %; the threads are the engine's, not the study's |
| `nova-shell`, `-near` | threads, sheets, knots | `kinds/star/nova-shell.ts`, `shell-points.ts` | not yet; its draws are its own |
| `dwarf-nova…`, `polar`, `x-ray-pulsar…`, `x-ray-burst`, `hole-pair…` | a star that feeds a companion | `systems/feeding.ts`, `kinds/star/feeding.ts` | `dwarf-nova…` and `polar` by pixel, light within 1.6 % (`-star-near` 2.6 to 4 %): the giver's spots are drawn from its seed and stand at other places. Not compared: the X-ray ones, `hole-pair…`, and the engine's own colour of the hydrogen lines |
| `o-star`, `wolf-rayet`, `wolf-rayet-nebula`, `fast-star`, `be-star`, `carbon-star`, `brown-dwarf`, `white-dwarf-rubble` | stars whose look is their gas or dust | `systems/gassy.ts`, `kinds/star/gas-star.ts` | by pixel, light and lines within .2 %, but for `fast-star`, not compared. The colours of the lines are the engine's, by wavelength |
| `sun-loops…`, `sun-flare-loops`, `sun-ultraviolet`, `sun-colours`, `red-dwarf-x-ray` | hot loops on field lines | `kinds/star/corona.ts`, `star-threads.ts` | not yet; its draws are its own |
| `sun-eclipse`, `sun-ejection` | white corona, gas thrown out | `kinds/star/white-corona.ts` | streamers, plumes and the front by place, exact; field lines come from a grid, not yet compared |
| `sun-grass`, `sun-prominence` | jets and fibrils in the hydrogen line | `kinds/star/star-curves.ts` | `star-curves.test.ts` |
| `supergiant-deep`, `pulsating-star` | deep soft edge; a beating star | `kinds/star/giant.ts`, `systems/pulse.ts` | the first as in `docs/ports/port-stars-holes.md`; the second not |
| `torn-star`, `-near` | a torn star falling in | `kinds/black-hole/feed.ts`, `kinds/black-hole/shaders/disc.wgsl` | stream, spray, bulge and shocks by place, exact; at spin 0, the study had .5 |
| `hot-disc` | small hot disc, X-ray | `body/hole/core` | rows of the disc in `hole-discs.test.ts`, exact; at spin 0, the study had .7 |

Not ported: prominences as curtains, gas that falls on a young star, two ordinary stars of which one feeds the other, discs of other elements and the iron line, light paths round a turning hole, two holes.
