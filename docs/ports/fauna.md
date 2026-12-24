# Living bodies

`src/fauna` holds what all animals share; a kind (`src/kinds/red-deer`) says which animal, where it lives and how its surfaces look.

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
- **A round.** A job works out 52 s of feeding, walking and looking about, 12 poses a second, that ends where it began. An animal reads it by the clock, each from its own moment.
- **Kept between visits.** `src/engine/shelf.ts` keeps finished work of any job that says `keep`, 256 MB at most, what was wanted longest ago goes first; a full, refused or slow store only means that the work is done again.

## Faults carried over

- The skin follows its bones and is not laid again on the moved flesh, so muscles do not swell and deep folds pinch at elbow and groin. The builder can do that (`posed`), at 0.1 to 0.2 s a pose.
- Left and right flesh of the red deer differ by 6 mm at one place (`both_sides_mirror` fails in the makers' own tests).
- Eyes are dark balls without lids that shut or an iris; ears stand on the skin; no whiskers, lashes or wet nose. The coat records have them.
- One clip a form: animals of one form do the same things at other times. Running, lying down, drinking and looking at one another are not there.
- Feet stand on a plane laid through the ground under the round, not on each bump. That, and a way across the land, wait for joints and places given by the clock.
- How much pigment a coat shows, where herds live and how many there are, are our numbers.
