# Built things: original left, new engine's page right

All pictures on the right are the engine's own page, drawn by a processor (SwiftShader). The debug panel is hidden with a style rule; nothing else is changed. They are taken before the light has settled ("rounds 0").

## pairs/craft-row.jpg (view craft-row, 480x270, 7 minutes, peak about 3 GB)

Holds: camera, every craft, markings, skins, direction and length of the shadows.

Mended since the first picture: dark and light pinholes all over the thin hulls. Coarse meshes turned small triangles over and pushed walls and ribs through each other.

Worse than the original:
- too bright; the white rockets lose their shading. The original stands in an evenly glowing grey studio with a sun of 5.5 % strength, the page has a full sun and no studio
- the grey wall behind the floor is missing for the same reason, the background is black
- the steel booster of the black rocket is patchy and brown where the original is an even grey
- hard stair-step edges on every outline
- a blurred ghost patch at the top left, left from an unfinished frame
- 480x270 only; not yet drawn at 960x540 or 1920x1080. No light round had finished when it was taken

## No picture yet

settlement-village, -city, -lane, -ruin, -coast, every building and street view, craft-dock, station-now, and every other scene with a living world.
settlement-camp has no original and no address yet.

Cause: the volume march for a world's air ("Compose body space", 230 thousand characters of WGSL) cannot be compiled by this machine's software driver within its memory.
- machine: 4 cores, 16 GB, commands limited to 13.4 GB
- page at 480x270, views work-b-cottage and made-dock: browser killed by the kernel at about 11 GB, after about 6 minutes
- the same program alone, outside the page: still growing when stopped at 12.2 GB. Without the air part the march builds in 4 s
- a third fewer buffer reads, and the driver's bounds checks off: stopped at 12.2 GB after 326 s, against 240 s with the checks on
- with ground light, atmosphere light, cloud light and the cloud march all blanked it builds in 8 s, so splitting it into separate programs is the likely cure

Needed in src/engine/render/picture (somebody else's): compose air in several smaller programs.

## Seen on the base branch, not from this work

- tests/unit/engine/run/things/strewn-ground.test.ts: 2 tests fail on pr/bones-2 too
- `shots check` on the twin asked before the first picture was up; `go` now waits for it
