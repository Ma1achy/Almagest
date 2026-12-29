# map-and-journeys

Branch `cloud/map-and-journeys`, from `pr/bones-2`.

**The proof is not done.** A route from a ground spot to another star is planned on the real universe at seed 1,
and a test flies it with a stand-in camera. No picture of it has been seen.

## What works

In the commands, `A` = `10/273/448/247/0>14/-1/0/0/16403` and `B` = `10/273/448/247/0>14/0/-1/-1/1535`.
Put addresses in quotes. Run them with `npm run almagest --` in an open session on `twin`.

- `map view web`, `map view 10/273/448/247/0`, `map view A`, `map view A>A5`: web of galaxies, star cells of a
  galaxy, orbits of a system, geology of a world's ground. Flags: `--span` m, `--zoom`, `--turn` and `--tilt` in degrees, `--most`.
- `map pick A X Y`, `map why A MARK`. The map has its own camera and never moves the visitor.
- A marked ground tile works as a departure.
- `map course FROM TO`: a transfer inside one system as before, or a long route drawn over the map.
- `route plan A>A5@10,20 B`: launch, leave orbit, cross at 12 m/s² and turn over, capture, orbit. Gives burns,
  dates, durations on both clocks, passes in order and the saved form.
- `route at FROM TO --at STEPS` (any date), `route arc`, `route why`, `route save`. A saved form replaces FROM TO.
- `route ride FROM TO --watch S`: places the visit's camera. S below 0 is the way from where the visitor stands.
- Map input (zoom, slide, turn, mark, glide): `src/ui/map/desk.ts`, not yet used by the page.

## Left

- Walking to the ship (`--pad lat,lon`, and so footpaths) answers `part-not-in-yet` on the real ground. It is
  tested with a fixture only.
- No landing at the far end, no route between galaxies, no docking on a long route.
- The crossing is a flight path only: no engine or fuel is modelled (about 300,000 km/s of proper delta-v each half).
- A long route starts from a world. A departure from a star alone is refused.
- Routes are not kept in the browser.
- Not checked in a picture: that star positions and ground directions match the renderer's axes.
- Not done: a new map field for the views.
- Taken from `old/map-ksp-2`: smooth glide with zoom by ratios, round ruler, marking apart from going.
  `old/arrivals` journey code was already on this branch.

## Needs

- `src/kinds/land/planet` ground face: give `wayTerrain`, which `src/engine/simulate/ways/face.ts` requires.
- `tools/cli/twin`: a frame stops with `ports2?.port1.close is not a function`, so `go` says the first picture is
  not up and nothing can be ridden on the twin.
- Page (`src/app`, `src/ui/controls/actions.ts`): draw the map for its `map` press with `mapDesk`, and call
  `flight(visit, trip)` once a frame to play a route. `src/ui/agent/visit.dev.ts`: give `flightFramesAt`
  (without it the frames come from the camera's place, after a `go`). Draw both stars' systems during a route.
- `src/universe/web/gives.ts`: where one galaxy is, and its axes. The map now searches out from its cell, and
  draws a galaxy's stars unrotated.
- `src/journey/ship`: pass `LocateCourse` in `plug.ts` (burn mode has none); let `rideJourney` take only `at`,
  so `trip/flight.ts` need not build a whole journey.
- `tools/checks`: four `dev-only` entries for `src/journey/ways` are mended (`npm run rules -- --less`).

## Checks

- Already failing on `pr/bones-2`: 62 new `rules` places, 3 type errors (`src/app/main.ts`, two tests),
  33 tests in the 71 files that read this code (same count with and without these changes), among them
  `tests/unit/session/plug/checks.test.ts`.
- `npm run promises`, `validate:wgsl` and `help` pass. `rules` adds nothing.
- Passing: `tests/unit/session/map`, `tests/unit/journey`, `tests/unit/ui/map`.

## What to look at

Seed 1, date 0. `route plan A>A5@10,20 B`: 0.266 pc, 59,039,322 s outside, 50,189,232 s aboard, 0.763 c at the
turn. On a real chip, once the page is wired: ride it from Planet 5 of `A` and watch the four joints between legs.
Map: `map view A>A5`, then pick a ground tile.

## Gone

`chartMarks` and the old fixed map camera, and `signs()` on the map face. Last in: `8f5f4df9`.

## Numbers and behaviour that changed

- `tests/unit/session/map/course.test.ts`: its star address held no star and the test failed; it now names `A`.
- `map view` answers with its camera, ruler and what is still coming; marks inside the place looked at come first.
- The `map` example names a star that exists.
- `planShipWay` can launch from a given ground height (`heightM`, 0 as before when not given).
