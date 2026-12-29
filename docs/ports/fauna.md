# Living bodies

`src/fauna` holds what all animals share; a kind (`src/kinds/red-deer`) says which animal, where it lives and how its surfaces look.

**Two body builders.** `core` (below) grows the deer. `cast` is the newer one, whole from cloud/dinosaurs 9aba078c8: it holds that of animals-2 with creature-generator, reptiles and feathers, and grows dinosaurs, horses, wolves and the generator's animals. Build on `cast`. `core` stays only until deer and birds are taken up again and hold the same on `cast`.

## Imagined animals and those of the casts

| Part | From | Moves |
|---|---|---|
| `plans`, `flesh` | cloud/aliens-2 9a5b72c02 and cloud/aliens-vesper b259b122b: thirty-six designs, sixteen drawn out with coats, poses, films | TypeScript whole; the skin in Rust whole, as wasm |
| `motion` | cloud/motion 7c264ed69 (with creature-generator's `plant.rs`) | Rust whole, as wasm |
| `beasts` | cloud/alien-beasts, life-core of cloud/creature-generator | TypeScript whole; they stand as they stood in their pictures, the clock does not move them yet |
| `cast` | cloud/dinosaurs 9aba078c8: body, reptiles, animals-2, creature-generator, feathers, dinosaurs | Rust whole, as wasm; threads and files taken out; the tracers' laws of skin, eye, horn, hair by line in `plans/being.wgsl` and `engine/matter/matter-light.wgsl` |

`kind.ts` makes a kind of them (`kinds/alien-animal`, `kinds/animal`). `cast/casts.ts`, `sizes.ts`, `bred.ts` and `counts.ts` are written by `tools/fauna`.

## The deer's builder

| Part | From | Kept | Left there |
|---|---|---|---|
| `core/src/body` | `body` on cloud/animals-2 540087f4c, with the later mends of cloud/dinosaurs (`place=`, plates, outlines, fewer rounds for drafts) | skeleton, joint ranges, muscles, fat, skin pulled tight, hard parts, records | the tracer, the picture and file writers |
| `core/src/go` | `creature-generator` 78a814fab (`rig`, `gait`, `go`) and the laws it takes from cloud/motion 7c264ed69 | footfalls found from the feet, any moment without history, planted feet, flight and swimming | the worlds, families and filters of creatures |
| `core/src/coat.rs`, `records/red-deer.*` | `animals-2` | the painted coat: pigments, length, lie, bare places | planting of single hairs, the light on one hair |

`animals` (cloud/earth-animals) was not taken: its deer is an older, hand-made body, and `body` replaces it. Cloud/motion's `Walker` was not taken either: it remembers its last step, and here the clock alone must say where a foot is.

## What was mended or added here

- **Growing in seconds.** The skin began as a fine net and was pulled tight for 130 rounds. Now a coarse one is pulled tight for 30 and each finer level splits it and goes on from there. A hind of 63 000 points took 24.4 s at once; one of 75 000 points now takes 4.0 s, and lies within 6.2 mm of the other at 99.9 % of its points (`core/examples/levels.rs`; one core, native; wasm takes about 1.6 times as long). A level moves the points of the one before by 0.3 mm in the middle and 2.3 mm at 99 %.
- **Thin legs.** Nets coarser than five times the record's cell lost the shanks (`core/examples/legs.rs`): that is now the coarsest.
- **Feeding.** The found gaits had no way to put the head down. The neck now goes down until the mouth is at the ground.
- **A round.** A job works out 52 s of feeding, walking and looking about, 12 poses a second, that ends where it began. `round.ts` takes it apart: where the animal goes is the way of its place (`engine/way.ts`), at the height of the ground under each half second of its walk; the clip keeps the body on that way. Both together are the builder's motion to 1 mm. The bones stay in the job's work and are read in the shader by the clock: `Kind.joints` would work out the same 60 or so bones for every animal in every picture on the page's side.
- **Kept between visits.** `src/engine/shelf.ts` keeps finished work of any job that says `keep`, 256 MB at most, what was wanted longest ago goes first; a full, refused or slow store only means that the work is done again.

## Faults carried over

- The skin follows its bones and is not laid again on the moved flesh, so muscles do not swell and deep folds pinch at elbow and groin. The builder can do that (`posed`), at 0.1 to 0.2 s a pose.
- Left and right flesh of the red deer differ by 6 mm at one place (`both_sides_mirror` fails in the makers' own tests).
- Eyes are dark balls without lids that shut or an iris; ears stand on the skin; no whiskers, lashes or wet nose. The coat records have them.
- One clip a form: animals of one form do the same things at other times. Running, lying down, drinking and looking at one another are not there.
- The body follows the height of the ground, but it stays square to one plane, and its feet are not set on each bump.
- How much pigment a coat shows, where herds live and how many there are, are our numbers.

## Between the levels (measured, 8 sides)

How far the outline moves from one skin to the next, mm: half / 95 % / 99 % of its points / most; then the share of the outline's area that changes.

| Skins | Hind | Stag |
| --- | --- | --- |
| 1 to 2 | 2.0 / 7.7 / 10.0 / 53, 3.2 % | 2.0 / 6.0 / 14.0 / 64, 3.3 % |
| 2 to 3 | 0 / 4.0 / 7.7 / 36, 1.1 % | 2.0 / 6.0 / 15.3 / 67, 2.8 % |
| 3 to 4 | 0 / 2.0 / 4.0 / 59, .6 % | 0 / 2.8 / 7.7 / 72, 1.3 % |

Stated errors are 45, 20 and 9 mm. The few largest moves lie at gaps and small parts; their cause was not looked for.

## Size and age

A body is grown at the size of its record and leaves the builder `size` times as large; the walk is worked out under a pull `size` times weaker, so its stride takes its true time (hind .89 s, stag .95 s, calf .74 s at a walk). A stag is 1.14 times a hind. The young have proportions of their own (longer legs, larger and shorter head, narrow trunk); those shares are estimates. The maker's rules scaled bone lengths but not the places of the muscles, and moved limbs along their bones: its young had lumps and lost their shanks.

A coarse net is cast slightly too thick and pulled tight, so a shank thinner than its cells is not lost (`no_leg_is_lost_in_a_coarse_skin`).

Not there yet beside the old pictures: a calf's spots, iris and lids, whiskers, a close smooth coat (tufts are few and broad), light throat and muzzle.
