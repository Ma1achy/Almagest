# Ground and rock: ORIGINAL left, NEW right

Every NEW picture is the engine's own page, drawn by a processor (SwiftShader), 480x270 unless said otherwise, one ray in every pixel, interface hidden. The page is opened without `--page bare`, because that also opens the interface and first draws the opening galaxy; the light is held with `stop` and saved with `look`. A software renderer never shows the fault of shattered ground on a real chip, so nothing here says anything about that.

| View | Drawn at | What holds | What is worse |
|---|---|---|---|
| star-dunes | 24c956de | Every crest, slip face and shadow edge where the original has it. Sky blue, shadows 0.21 of the lit slope against 0.17 (0.32 before the haze was mended) | Undulations of the foreground too soft, contrast 0.21 against 0.31: the ground was lit as fully rough where the original is plain matte, mended after this picture. Sand paler, less golden. Sky near the horizon lighter. Jagged edges at one ray |
| stone-circles | d4e5431b | Every ring, ridge and moss patch, down to single stones; warm ground, blue-grey shade with weight, shape and light of the hills | Area for area 1.2 to 1.3 times too bright, most towards the Sun: painted ground kept a sheen where the original's matte soil has none, mended after this picture. Shade a little too blue (blue 1.46 times the original's in the darkest tenth, red equal). Every edge stepped and stones coarse at one ray and 480x270 |
| rock-granite | 4ce962d1, before pr/bones-2 at ae3f14c9 was merged | Every block, ledge, joint and boulder of the wall; the shadows on it; sky. Light of the lit faces within 8 % of the original's | See "The wall, measured" |
| column-coast | 724e1eab | Sky, sea and the far cliffs | No column near the eye: see "Basalt columns". Sheets of green water over the land on the left |

## Cost on 4 cores, 16 GB

- 8 to 24 minutes a view at 480x270; the graphics process stays under 1.5 GB.
- Before painted ground had a small program of its own, that process grew to 11 GB while it translated the large soil shaders, and died.

## Why the ground was white and blue

In two sentences: the air sent four times too much blue light of the sky onto the ground, because the light scattered out of a beam facing the Sun was given to level ground without the sine of the Sun's height, and a gas table with missing points took a quarter of the Sun's own light away. The meter then lifted this dark, blue picture to middle grey, so grey gravel came out as snow.

The trunk has mended the first by its own way since ae3f14c9 (the original's air, with dusk), and that way is kept here; the gas tables are mended only on this branch.

1. Reflectance is right: grey soil 0.345 / 0.310 / 0.238 at 0.61 / 0.55 / 0.465 um in both, digit for digit; mean over the rings 0.294 / 0.262 / 0.201.
2. The light, not the eye. Sun and sky on level ground, the Sun 15 degrees up, over the light above the air, as screen colour with the Sun above the air as white (`lookMatrix`; `crossing.ts` is not on pr/bones-2 at 7155e248 nor here):

   | | Sun | sky |
   |---|---|---|
   | original | 0.73 / 0.63 / 0.40 | 0.024 / 0.041 / 0.077 |
   | page before | 0.54 / 0.49 / 0.33 | about 0.05 / 0.10 / 0.24 |
   | page now | 0.70 / 0.60 / 0.39 | 0.019 / 0.036 / 0.077 |

   So the sky is as blue as the original's by its own right, and no eye needs to adapt to it: it was four times too strong, on ground that also got a quarter too little Sun. Two causes, both for every world with air:
   - `shaft.wgsl` and `makers/shared/light/sources/incident.ts` took the scattered share of a beam that faces the Sun and never multiplied by the sine of its height (d68db878).
   - `makers/shared/light/adapters/air.ts` held a second copy of the gas tables without the points between the lines of oxygen, so clear air took 5 to 7 % of all visible light per air mass. One set of tables now, `core/physics/light/gas/depths.ts` (d4e5431b).
3. The meter lifted the picture to middle grey. The original exposes by the Sun and sky that fall on the place; `hand-meter.ts` does the same for recorded places in Earth's or dusty air (78130bd1).

## Alpine valley

The page grew to 7.7 GB there and was killed. Each worker that needed the height of the ground first laid half a million trees and stones (90 s, 1.2 to 2.2 GB each). They are now laid where a page asks for them, stone for stone the same: under 0.5 GB and 10 to 15 s near the eye, nothing further than 120 m away; one worker lays the things. Not drawn yet.

## The wall, measured

Light with each film undone, area for area, the original against the page:

- Joints: no ray slips between two blocks. Pixel (160, 160) of 480x270 meets rock at 19.72 m, the underside of a block, whose face leans so far from the eye that the cosine is 0.16. The old skyParts mirrored 42 % of the sky there however rough the rock was. pass.wgsl of ae3f14c9 has it mended; to be drawn again.
- Lit faces are 1.02 to 1.08 times the original's in every band, so they are not paler in light; they look so for want of grain. Fine relief on a half lit face is 0.10 against 0.17: the wall is cut into corners 10 cm apart where a pixel is 5 cm.
- Moss has 0.71 of the original's blue, and half its fine relief (0.20 against 0.43): painted ground holds one colour for up to four pixels. Since 2d4a1f25 the ground of sixty recorded places is worked out at every pixel by its own law instead.
- Shade is lighter than the original's, 2.2 times, and bluer.

## Basalt columns

They exist: `column-coast`, `rock-causeway-near`, `rock-causeway-high` and `fault-columns` are recorded places whose maker holds each six-sided column as solid rock, drawn by the kind `hanging-rock`. Two faults kept them off the page:

1. Places with water stand 60 m over the reference sphere, and the page did not know it: it took the eye for 65 m high, and looked for rock no further than 45 m. All close rock of all such places was missing. Mended in 4d30a876.
2. The clock of the light asked the device for 13234 timing readings where a set holds 4096. The device then refused the whole submission, and the picture stood still, black and half made. Mended in 724e1eab; any view with many passes could meet it.

## For others

- `sea-calm` in shots.json names `calm-boat.png` as its original, which `design-flight.test.ts` refuses on pr/bones-2 at ae3f14c9 as well.
- `look --settled` never takes the picture while light is still being gathered: "picture work" counts as late, though one ray in every pixel is meant to be enough.
- Painted texels cover every recorded place without named soils until its law is written for each pixel (`tools/build/law`); a place with its own law takes that instead.
- `near-crystal-soil` is 1904 lines against 1900 on pr/bones-2 itself (7155e2481).
