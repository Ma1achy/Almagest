# Star systems in the engine

Reference: saturn-lit, saturn-unlit, saturn-bands, ring-crescent, shadow-from-orbit; not drawn by the engine, the rings' shadow falls short in a first picture; missing: chip pictures of all five and a flight between two worlds as a clip.

Every star has a system: suns, planets, moons, rings, belts and comets on Kepler orbits, made from a seed when one sets out for it, right at any date, and open to change. It is drawn by the body pass that was there; nothing here is a second renderer.

## What it does

| Part | Where | How |
|---|---|---|
| Record | `src/universe/systems/record.ts` | Plain numbers in metres, kilograms, seconds. One star or up to six in nested pairs; planets round a star or a close pair |
| From a seed | `make.ts`, `bodies.ts` | Rules of `cloud/planet-discs-3` (giants, tight families, loose rocky worlds, ice beyond the snow line, moons from discs, impacts and capture) and of `cloud/many-suns` (how many stars, how wide). About 0.5 ms a system |
| What lasts | `stable.ts` | Holman and Wiegert 1999, Mardling and Aarseth 2001, spacing in Hill radii, and Laskar and Petit 2017 for the swings planets can ever get. Asked when a system is made, never later |
| Positions | `orbit.ts` | Closed forms of `clock.ts`. Phases in whole numbers, so a date a billion years off is as exact as today. The planet's equator is the plane its moons keep to; a locked moon keeps one face to it |
| Picture | `src/engine/body/system.ts` | The record as spheres for one moment and one eye. Eclipses, transits, phases and shadows come from the light law that was there |
| Rings | `kinds/ring/ring.ts`, `ring.wgsl` | A flat sheet with its depth by radius in a texture: single scattering and an estimate of the rest, lit and unlit side, the planet's shadow on it and its shadow on the planet, own heat |
| Session | `src/session/star-system.ts` | Holds the one system a session is at; picks stars; gives the map its orbits, belts and names |
| Interface | `src/ui/engine.ts`, `digicam.ts` | Go to, follow, orbits on the map, a page for every number of every body |

**Light.** Colours are not stored: reflectance by wavelength (round shapes, PRIOR), a temperature for every place, black-body suns. A star picked in the galaxy shares its red light among the suns of its system, so arriving adds none.

**The road.** *Places, Views, Star ahead*, or a double click on a star that stands apart while flying. The seed comes from the galaxy's seed, the star's number and place. The system is made at once; the star field's point leads the way until the field's near limit passes it, and there the system's suns take over, in the same picture. Never both, never neither (tested).

**Edits.** Each changed value is one entry, `{"B1.orbit.e": 0.2}`, in the link beside the seed; the record is made again from both. `-id` takes a body away. Values out of bounds, or not numbers, are passed over.

## The switch

There is none to turn: with no system in the scene nothing of this runs, and the ring shader is not even made. A system with no rings uses the body trace as it was, word for word. Checked: the shader's text, and the linear light of the built-in two suns before and after this work, equal bit for bit (software, 320 x 200).

**The setting that bounds the cost** is *Bodies of a star system* (`systemBodies`, 4 to 32, first 16): the most spheres in one picture. The suns, the ball one is at, then those that send most light.

## Hooks in shared files

| File | Hook |
|---|---|
| `engine/body/scene.ts` | `Sphere.reflects`, `.ring`, `spin.axes`, `spin.way`; `BodyScene.calm`; `sentAt` |
| `engine/body/frame.ts`, `engine/body/warm.ts` | read `reflects`; heat of far bodies by `brisk.ts` when `calm` is set |
| `engine/body/pass.ts` | rings are an optional part of the trace (`engine/body/parts.ts`, `ringPart`) with two bindings (17, 18); its pipeline is made only for a scene that has them |
| `renderer.ts`, `renderer-owner.ts` | `prepareBodies`, `heldStars`. The error road wrote the scene as JSON and could not write its time (a whole number of 96 bits): mended in two places |
| `makers/galaxy/subsystems/camera-starfield.ts` | `held()`: the stars now in memory, to pick one |
| `session/renderer-session.ts` | `starSystem`, `showSystem`, one line in `frame` |
| `ui/engine.ts`, `ui/digicam.ts`, `ui/schema.ts` | names, flights and time for any system; pages `bodies` and `body`; `systemBodies` |
| `headless.ts` | `starSystem` for tools |

## From the join (24 December 2026)

Joined at 4f6580d5d6: records from a seed, orbits by the clock, a star of the galaxy opened as a system, values to change, rings. To mend on the port's branch, most important first:

1. Done: rings hang on fixed places of the trace (`engine/body/parts.ts`).
2. The tables of reflected light (`REFLECT` in `engine/body/system.ts`) are the port's own. They move into the shared material rows when the spine brings them (`src/engine`); until then add no second list of them elsewhere.
3. A star clicked in the sky comes before a galaxy behind it. When the eye enters another galaxy the star system is closed (`universe.ts`, `arrive`), as its place is in the old galaxy's units.
4. `update()` builds a JSON key a frame. Compare numbers instead; it runs in every moving picture.
