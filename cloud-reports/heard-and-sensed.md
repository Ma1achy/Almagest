# Heard and sensed

## What works, and how to ask

- `sound about LAT LON [SPEED] --address WORLD`: what a walker hears there, loudest first, in dB, each with why; and what is silent, and why.
- Wind (crowns, grass, rock), rain, surf and streams, animals, footsteps, a town, vehicles. Near ones one by one, far ones as one sum of powers, through the air or water there. No air, no sound.
- Enclosed places ring: a room is found by rays up and to the sides, then traced with first bounces and a tail.
- The page: the first press or key opens sound. The camera's knocks and rings, and the soundscape on the ground, play from then. `?sound=off` keeps it shut.
- `doctor` has a line for sound. Map field `planet.surfSound` (acoustic power of breaking water, W/m²).
- Echo, warmth, laser and eye as whole pictures: `sense laser WORLD X Y Z DX DY DZ REACH CELL HEIGHT picture WIDTH HEIGHT`. One sweep for each pixel answers all four; the answer is RGBA in base64.

## Heard while walking

Universe seed 12, clock 0, world `10/252/234/254/0>10/-1/0/-1/1547>A1`. Directions are body-fixed.

| Place | Real or built | Heard, loudest first | Why |
|---|---|---|---|
| Wood, direction (-0.404, -0.774, -0.488) | real | insects as a sum 45 and 39 dB; crowns 38 to 29 dB, near and far; single insects 32 dB; own steps about -1 dB, as good as silent | 4.7 m/s of wind in broad and some conifer crowns 52 m high; small animals of the life web. About 48 dB in all |
| Shore, near (0.753, 0.122, -0.647) | real | surf as two sums 48 and 46 dB; wind about rock 43 to 36 dB; faint animals; no steps | 0.8 m waves every 3.6 s, 141 m off; 6.3 m/s of wind. Hail falls and has no sound law. About 52 dB in all |
| Town | built people, built land | fires 43 dB, walkers 40 to 37 dB, voices 38 dB, the rest of the walkers as a sum | 30 out of 600 in a village |
| Cave | built stone chamber, earth floor | own steps 50 dB, their echoes 36 to 28 dB | rays find a roof and walls, so bounces and a tail are traced |

At this shore the contact system finds no ground under the walker, so no step is heard; why is not known. No speed or picture was judged: there is no graphics card.

## One scene by eye, echo, warmth and laser

`heard-and-sensed-four-ways.png`: eye, echo (top), warmth, laser (bottom), at the wood above, eye 2 m up, looking north and a little down, 48 x 30, 90 degrees, reach 60 m. The same trunks stand in eye, echo and laser. Warmth is nearly one dark tone: the light system gives 87.82 to 87.90 W/m² everywhere. Eye casts no shadows.

## What is left

- On the page nothing between a source and the ears is traced (free field), and tails are traced only where enclosed. A contact ray costs 0.25 to 1 s among trees, so even that stalls the page.
- Mills, workshops and other machines are not heard. Vehicles hum and rush from words, not from their parts.
- A town is heard only within 400 m, all about the walker.
- Wading is silent.

## Needs

- `engine/simulate/solid/face.ts`: many rays, or a space kept for a region. Now each sweep builds its own.
- `makers/life/biospheres`: dated tool-using lineages. On seven worlds tried, `peoples` answered `part-not-in-yet` for them; on six others, no peoples at this date. So no real town was heard.
- `makers/built/settlements`: where a site lies from a spot.
- `makers/land/terrain/landforms/water/channels/passage.ts`: the bores on the world above are about 3 µm across, so no real cave can be walked.
- Light: surface emission by stuff, for the warmth picture.
- `makers/shared/sound`: a step on bare granite or basalt is about 5 dB at 1 m against 64 dB on gravel; records for wheels and works; hail and snow.
- `machines` was not among the faces this work may read.
- `engine/render/sound/plug.ts`: the help of `sense` does not say `picture`; the command line cannot write the RGBA as a PNG.
- `engine/render/frame`: `camera/senses/pass.gpu.ts` draws these senses on the card and nothing runs it.
- `core`: `visibleBands` of `render/matter/surface/answers.ts`; `senses/picture.ts` holds a one-line copy of it.
- `tools/checks`: `npm run rules -- --less`, since the page now runs the sound files that were listed as for tools only.

## Choices made with nobody to ask

- New folder `src/engine/sound/around`.
- Where the weather gives no molar mass, it is worked out from its mixing ratio and humidity; perfectly dry air is `part-not-in-yet`.
- The weather column starts at the reference surface; ground a little under it takes the air on it.
- Priors (share of animals calling, people out of doors, far share of a wood) are marked `PRIOR` in the code.

## What to listen to

The same calls give the same sounds. The six-second renders of the four places were sent with the run and are not in the repository. On a machine with a speaker, open the page on the world above, land, walk, and press a key.

## Numbers that changed

- `echo` and `sense echo` on bare land used to fail on the material `rock`. The stuff now comes from the substances at that spot.
- No law or record changed. A make may now carry a count: powers add, and from eight up it is one noise of the same spectrum.

## Gone

Nothing.

## Checks

`validate:wgsl`, `promises` and `help` pass. `rules` and `tsc` report the same as the base branch and nothing new. The whole unit suite does not finish within 50 minutes here. In the part that ran, and in the files that read this work, the failing tests are the same ones, by name, as on the base branch (93 and 11); they are not mended here.
