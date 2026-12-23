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
The live plans for real telescopes drop wings that hold under 10^-4 of the light. A sun is 10^5 times white even when the picture is
exposed for the planet, so there those wings show.

`telescope-wings.wgsl` adds them, for any light and any instrument with a real pupil; the ideal camera has none by design. The bright pixels
are listed by cells of 16 pixels, each with its light and centre, so glare starts from what is left of a bitten or half-covered sun.
Bright means that the wings of a whole picture as bright could reach 2% of white. Each point of a 4-pixel grid sums the wings of the cells by the
laws in `observe/wings.ts` (straight and curved edges of the pupil, struts, the scatter of the glass or the eye), only outside the square the
kernels already fill, and the source gives up the same light. The transforms cannot do this: single floats hold 7 digits, a sun needs 14.

It follows the light meter, which therefore does not see it and cannot swing with it. Pictures of several filters and film do not have it yet;
linear readbacks leave it out, since it depends on the exposure.

### Pictures that do not count

Until 23 December 2026 the capture tool did not wait for a camera's exact optics, and the temporary ones were not finite where
a lens's blur fits inside one pixel: everything but the glare came out black. So every still from a real camera taken before
that date's fix is invalid: Alexa, Hubble (`suns-hst`), amateur (`suns-amateur`) and eye (`suns-eye`, `bite-eye`, `near-eye`,
`galaxy-eye`), and the film pairs of the meter. The ideal camera has no such step, and its pictures stand.

## Exposure in motion

A lit planet is about twenty stops brighter than the sky behind it, so the light meter's reading jumps when the planet comes to fill enough of
the picture. Exposure and display levels go two thirds of the way to a reading in 0.45 s, by ratios, but never so far that the picture's mean
moves faster than 30 of 255 levels a second. The meter keeps the last reading's bins for this. The sky goes dark at an even pace; the
stops between sky and planet, where nothing changes, pass at once. Snapshots and a change of instrument go at once.

The meter reads by area. Its field is the light that a thirtieth of the picture exceeds; a sun, star or disc smaller than that counts as no more
than 3 stops over it, and light 12 to 16 stops below it has no say. One rule for all, tested by numbers on a planet on black, a galaxy with bright
stars, a sun over ground, and the Milky Way over ground (`compareMeter`). 
What the camera is aimed at, locked on or flying to counts at least half as much as the whole picture, however small it is (`meter-subject.ts`):
a ball of 6 pixels' radius is exposed for itself. A sun is a subject only when the camera is locked on it or flies to it. The weight fades
in between 2 and 6 pixels' radius, and as the ball comes to the middle, so nothing steps.

## Ground pages

`body/land/`: a dry world without air, made by workers. A page is a pure function of face, level, place and seed: 64 cells a side, shared
edge nodes, 18 bytes a texel.

| Layer | Format | Content |
|---|---|---|
| height | rg16f | metres from the page's middle; variance of the slopes left out |
| share | rgba8 | the first four of five substances, by the names in the page's head; what the five leave of 1 is the head's mean of the others |
| state | rgba8 | loose cover, wetness, what grows or lies on it (grass, snow: zero here), share of the fifth substance |
| cover | rgba8 | square root of the ground under loose pieces over 2 m, 0.5 to 2 m, 12 cm to 0.5 m, and finer |
| horizon | 2 x rgba8snorm, half resolution | edge of the ground in eight directions |

- **The horizon table is for sky light and far shadow only.** Its steps (about 0.7 degrees) are wider than a sun. A sun cut by a ridge comes from a
  march over the pages (`land_edge`), tested with a ridge crossing the disc: the edge is within 0.07 of the sun's radius and the share within 0.043.
- **The five substances are per page.** Neighbours that name different ones agree on their edge to 0.01 of a share: the running sum over the whole list is rounded, not each share (tested, also over cube edges).
- The class "finer" means loose stone only. Grass and snow go into the third state value, not into it.
- Spectra are provisional numbers; dust beyond 2 um is a stand-in.
- Bounced light is not there yet: `land_around()` returns zero, and shadows are black.

## The scene's redshift

All light of a body is moved by the scene's redshift, as the galaxy's stars are (z = 0.023 by default). In green the suns then
send 0.90 of what they would at rest.

## For step 2, the stored sky

It replaces `M`, and needs nothing else changed: the raster already takes `through`, and the scene pass adds the layer.
`u_acc.hidden` (two cones) tells the march which rays no one sees; a stored sky can use the same.

## Air

`body/air.ts` makes the tables, `body/air.wgsl` marches one scattering along each ray, 24 steps, through them. Dust is solved
as spheres (Mie), so its colour and its glow about a sun follow from its size and what it absorbs; the later light is even in
all directions (Hillaire 2020). It stands in for the solver of planet-air-2 (harmonics, order 4), which is right in thicker dust.
Not there: air beyond 3 um (its bands and glow), light bent by the air, ridges' shadows in the haze, dust that varies from place to place.
