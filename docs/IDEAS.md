# The interface: what was asked for

`[x]` in, `[ ]` not yet, with the reason. Code: `src/ui/` (drawing and state), `src/controls/` (hands), `src/app/interface.ts`.

## How it feels

- [x] Pixel face over a photoreal scene, small, calm, nearly empty at rest
- [x] Never another layer: nothing dims, blurs, covers or stops the scene; flying goes on while a list is open
- [x] The first Digicam layout: wheel of eight, arrows and middle, bottom line, tall gauge, lists at the right
- [x] Fades to one small sign; hide everything with H; how soon is a setting
- [x] Clean letters in one colour. Screen effect: Off, Light (as it comes), Strong
- [x] No prose: names, values, units, actions
- [x] Costs nothing while nothing changes
- [x] Sounds of a small camera, made in code, off at first: on or off, beeps, volume for all and for each kind, output in mono, stereo or for headphones
- [ ] Sounds of the engine and ship, wind and water, animals, data, voices. Nothing makes them yet; each gets its lines in Settings when it does
- [ ] Motion of the wheel as it turns. First pass jumps

## Hands

- [x] All by keyboard, one key one meaning, the letters shown are those of the visitor's own board
- [x] Keys, mouse, pads and fingers from one table of actions; every binding can be changed; swap, reset one, reset all
- [x] Pads: hints follow the device in the hand, whole interface by pad, set-up for pads with their own order, dead zone, speed, invert
- [x] Keys can be typed into any number; undo and redo everywhere
- [ ] One-handed sets of keys. They were written for another set of actions and must be made again
- [ ] Letters by pad in Find. Results nearby and scenes can be reached without typing
- [ ] Shake of the pad; flights that can be played again (the parts are in cloud/controls)

## Moving

- [x] Orbit, fly, walk where there is ground, and the ground cannot be flown through
- [x] Reticle with speed and height; nav ball; both named in the bottom line, reticle on at the first flight
- [x] Fly to a world, a moon, a star, or out to the galaxy, in one flight that looks at where it goes
- [x] A place on the ground by latitude, longitude and height
- [ ] Transfer orbits, choice of ways, burns and time warp. cloud/orbital-travel is a first pass and no scene has moving worlds yet
- [ ] Near light speed and warp, and their effects on the view. Not in this engine; the switches come with them
- [ ] Observatories and things in orbit. They need the real solar system

## Map

- [x] Called Map, key M, a folded map as its sign; the same view from farther out; Map or Back returns to exactly where you stood
- [x] Chart over the living scene: circles of distance, grid of the globe, scale, names, You, kept pictures, choose and Go
- [x] Steps: world, star system; galaxy
- [ ] Orbits. The one star system stands still; circles of distance are drawn instead
- [ ] Coast lines, heights and names on the globe; names of arms. The engine has none of them
- [ ] The way you came

## Light

- [x] Gauge with rainbow and changing wave, needle, name of the light; the three colours of the picture beside it as the legend
- [x] Sweep from radio to gamma rays; each channel's centre and width; filters; what a band leaves out is said
- [ ] Views of numbers: each element, density, metallicity, true temperature, beside dark matter, which is in. The engine must measure them first
- [ ] Views by laser distance and by echo. Asked for; the engine has neither
- [ ] Palettes and gradients of one's own. The engine shows three channels as red, green and blue and has no other mapping

## Camera and pictures

- [x] Every camera, telescope and film of the engine, lens, body, film and print parts, exposure, sensor, process
- [x] Take a picture; album; a picture is a way back to its place and time; keep a place without the shutter
- [x] The place is written into the file; drop it on the page, or open it, to go there
- [x] Signal path: the camera's graph of eight stages, the light after each as a small picture, every stage opens its values, and the light can be led past the lens
- [ ] More lines of the graph that can be laid otherwise. The engine has one
- [x] Films shown by the scene itself on each of them, made while nothing else is drawn
- [ ] A field guide filled by one's pictures: kinds in the universe, then each system, world, its life and its people
- [ ] A code hidden in the colours that survives compression and cropping. cloud/picture-codes is a first pass, to be joined
- [ ] Short links and printed codes (cloud/share-links). A link works, but is long
- [ ] Two-stage shutter. Focus and depth of field are in the engine (`src/photometric/observe/focus.ts`: `focusMode`, `focusM`, `focusAt`).
- [ ] Planner: what a camera at a place and date would see. It needs the real sky and air (cloud/observe)

## Finding, looking, changing

- [x] Find: things near by with distance, scenes, pictures, cameras, settings, actions, a seed, a date, a place on the ground
- [ ] Find by kind and property among all galaxies, stars and worlds, and nice names. cloud/names-and-search finds things the engine does not show yet
- [x] Look: name and short facts at the edge, corner marks for two seconds
- [x] Measure: a mode of its own; between two points, sizes, height, latitude, view, scale
- [x] Jets of young stars, 0 to 32, in Edit, Gas
- [x] Edit every value of a galaxy; list of what was changed, put back one by one; seeds; new galaxy
- [ ] Edit worlds and stars. The star system is fixed in the engine
- [ ] Compare before and after by holding a key; age of a galaxy

## Time

- [x] One clock; run, stop, faster, slower, step, go to a date; mergers and lens delays play
- [ ] Weather, seasons, eclipses to jump to. Nothing in the engine has them yet

## Looks

- [x] Signature, Eye without limits, Hubble gallery, Night, press looks, dark matter
- [ ] Ink, chalk, watercolour, oil. They are on their own branches

## When things go wrong

- [x] One dark screen with the mark and the bar until the first whole picture stands, true amounts only; later waits are not shown, the picture before stays; a file that fails is named and asked for again
- [x] The interface is there before the engine and stays without it; one sentence and one button
- [x] Starting, starting again, stopped: from the engine's own event
