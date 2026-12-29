# Six ports in one engine

Light of the engine, lensing, early universe, zoom inward, discs in which planets form, nebulae: joined on 25 December 2026 from 6296f345. Each has its own report beside this one. Nothing here has been seen on a graphics card.

## What the body trace binds

COUNTED from the shader text by the rule of `tests/unit/body-budget.test.ts`; the portable limits are 16 sampled textures, 8 storage buffers, 12 uniform buffers and 4 written textures a stage.

| Parts in the trace | Textures | Storage | Uniform | Written |
|---|---|---|---|---|
| none | 5 | 7 | 2 | 3 |
| `small` alone | 6 | 8 | 2 | 3 |
| `birth` alone | 6 | 7 | 2 | 3 |
| `living` alone | 11 | 7 | 6 | 4 |
| `hole`, `sunview` or `bent` alone | 6 | 7 | 3 | 3 |
| `star`, `rings`, `close` or `zodiac` alone | 5 | 7 | 3 | 3 |
| `sun`, `giant`, `towns` or `thrown` alone | 5 | 7 | 2 | 3 |
| `thingsun` alone | 6 | 7 | 2 | 3 |
| all, with `hole` or with `bent` | 16 | 8 | 12 | 4 |

- As the six came, all together would have had 14 uniform buffers. So the rows of `birth` went into the shared tables (`engine/body/tables.ts`) and those of `small` into a storage buffer. No combination passes a limit now. No texture and no buffer is left: a further part must use the shared tables.
- Bindings of group 0: `sunview` 26 and 27, `bent` 28 and the hole's 21, `small` 29 and 30, `birth` 31.
- `thingsun` (32 and 33) holds the shadows that things such as trees throw on ground and mist; `sunview` those of land and clouds in the air. The numbers of the first lie in the shared tables.
- `hole` and `bent` never stand in one trace: they share a texture. In a scene of bent light a hole with a disc is black.
- `BodyPass.ask` (`engine/body/pass.ts`) takes the parts that the scene wants and makes a trace for that set alone. A scene pays for no part it does not have; `sunview` also needs the setting `hazeShadows`.
- The order along the ray is ORDER in `engine/body/parts.ts`: small, birth, living, sun, giant, star, rings, hole, close, sunview, towns, thingsun, thrown, zodiac, bent, fume.

## Where they meet

- A scene with a studied nebula is always marched and keeps no far sky, so a hole in it bends no galaxy.
- The first light is not in the far sky, so a hole does not bend it.
- The tests take every mix of the nine older parts; of the six newer ones each alone, each beside every other part, and all at once.
- Two films stand beside the looks: that of old worlds (`engine/camera/observe/scene-exposure.ts`) and that for what a sun lights (`engine/body/develop.ts`, the settings `litExposure` and `litFilm`). A scene that names its exposure (`exposed`, `greyAt`) keeps the first. Elsewhere, where one of the two settings acts, it takes the place of the first. With both settings off nothing of the second is there.
- Numbers of the look's uniform: 32 to 63 the first film, 64 to 79 the second. Of the meter's uniform: 52 to 59 and 60 to 71. Of the meter's state: words 146 to 149 and 150, 151.
- In a system's record `disc` is the kind of a black hole's disc, `birth` the disc or belts of a young or old star.
- The new scenes are in `ui/listed.ts`, none accepted: they open by their ids and are shown with `?all=1`.
