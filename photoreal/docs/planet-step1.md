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

## Frames

A lit sphere has two frames under its system: its own (the system's axes, metres from its centre, 0.4 of the way to the next sphere) and
its **ground**, which turns with it, inside 1.05 radii. `systemFrames(scene)` lists them for a moment; `ride(camera, frames)` carries
a camera on the ground to a new moment. Nothing in `body/` knows a galaxy or its scale: it takes `FlightFrames`.

- The system's own metres round to 0.03 mm at 2 AU, five pixels for ground seen from 1 cm. So near a sphere the eye is taken in the sphere's frame.
- `body/ground.ts` and `ground.wgsl` give places on the ground from an origin near the camera. Pages (step 3) should use these.
- From 1 cm to 100,000 km and back in 1,800 frames, the planet turning once an hour: a mark on the ground is drawn within 0.0015 pixels of
  double precision and the ground under a pixel is read within 0.0023 (picture 1890 high, 60 degrees). The largest change of the error in
  one frame is 0.0018. The origin moves 86 times and the camera changes frame twice. Run `node tools/body/check.mjs`.
- Near a planet the flying speed is at most 1.5 heights a second, so one key goes from the ground into space.

## Glare

A sun's light reaches the telescope pass whole: the sums before and after it agree to 1 part in 10^7, and the packed word does not clip.
No glare shows because the ideal camera's point spread is 3 x 3 pixels by design, and because the live plan for real telescopes drops
wings that hold under 10^-4 of the light. A sun is 10^14 times the galaxy's light a pixel, so there those wings matter: HST's give 10^-8 of
a sun's face at 100 pixels. They must be added for resolved suns, from the full point spread.

## For step 2, the stored sky

It replaces `M`, and needs nothing else changed: the raster already takes `through`, and the scene pass adds the layer.
`u_acc.hidden` (two cones) tells the march which rays no one sees; a stored sky can use the same.
