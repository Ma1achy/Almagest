# Step 1 as built: what to correct in planet-architecture.md

The lit ball under two suns is on `exp/planet-ball`: `src/photometric/body/`, `src/shaders/photometric/body/`. Where the code
and the plan disagree, the code is described here. Section numbers are the plan's.

## Departures

| Section | Plan | Built | Why |
|---|---|---|---|
| 2.4, 2.11 | Eight spectral nodes in a band set, and a `scale` per channel | Three channels in nMgy a pixel, packed as `packed-light.wgsl`. Each channel is the sum over its wavelengths of a temperature's light | `spectrum/` is not in the live base. The packed word spans 2^-50 to 2^76, so the suns fit without a scale. Step 0 can replace `Bands` in `body/frame.ts` alone |
| 2.5 | Near the horizon the strips lie level | They run up from the horizon, which cuts each one at an end | A level strip is wholly in or out, so the share would go in steps. Level strips are needed once each reads its own air: change this in step 5, with a part-covered strip at the edge |
| 2.5, 3.4 | A near limit per frame | The march keeps its near limit, which is part of its cache key. Only the star raster's start follows the system | Moving the limit would throw the march away in every frame of a flight. The light nearer than the system is `F`, from four rays |
| 7 | A real star's system | Two invented suns (1.2 Sun radii at 6500 K, 1.9 at 4300 K) at the place of alpha Centauri | The real pair is nearly one colour, and its planets are not known well enough |

## Smaller differences

- **Strips are not of equal width.** Their middles sit at `cos(pi (i + 1) / 9)`, with weights to match (second Chebyshev kind). The
  largest error in the share falls from 0.047 to 0.037 (two covers), and is 0.013 for a moon the size of the sun.
- Covers under 0.3 of the star's size use area times local brightness, faded into the strips. The plan says 0.15.
- `light_at(point, source)` has no `fp`: nothing filters by footprint yet. `share` is per channel, because limb darkening is.
- `layer_front` is one texel: the dust column and light in front of the system. A system is a point as far as the galaxy goes.
- The share passing falls on the march and on the stars behind the body in the raster pass, on the sky in the scene pass.
- At the edge of a sphere the light is averaged over the pixel in eight steps of the angle, so a lit rim thinner than a pixel keeps
  its light: against a picture 8 times as fine the total is within 1.5% for a rim 0.1 to 5 pixels wide. One sample a pixel
  gave 62% too much, in dashes. Ground from pages will need the same at a grazing horizon.
- With a star system in the scene the meter's bins are one stop wide and reach 2^49; `exposeForGalaxy` keeps the galaxy's meter.

## For step 2, the stored sky

It replaces `M`, and needs nothing else changed: the raster already takes `through`, and the scene pass adds the layer.
`u_acc.hidden` (two cones) tells the march which rays no one sees; a stored sky can use the same.
