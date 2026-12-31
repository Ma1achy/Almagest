# Ground and rock: ORIGINAL left, NEW right

Every NEW picture is the engine's own page, drawn by a processor (SwiftShader), 480x270 unless said otherwise, one ray in every pixel, interface hidden. The page is opened without `--page bare`, because that also opens the interface and first draws the opening galaxy; the light is held with `stop` and saved with `look`. A software renderer never shows the fault of shattered ground on a real chip, so nothing here says anything about that.

| View | Drawn at | What holds | What is worse |
|---|---|---|---|
| star-dunes | 24c956de | Every crest, slip face and shadow edge where the original has it. Sky blue, shadows 0.21 of the lit slope against 0.17 (0.32 before the haze was mended) | Undulations of the foreground too soft, contrast 0.21 against 0.31: the ground was lit as fully rough where the original is plain matte, mended after this picture. Sand paler, less golden. Sky near the horizon lighter. Jagged edges at one ray |
| stone-circles | 24c956de, before the matte mend | Every ring, ridge and moss patch, down to single stones; sky | About three times too bright and too blue, contrast 0.48 against 1.12. The original sets its exposure by the scene's own low sun and leaves this ground dark; the page meters the picture and lifts it to a middle grey |

## Cost on 4 cores, 16 GB

- 8 to 24 minutes a view at 480x270; the graphics process stays under 1.5 GB.
- Before painted ground had a small program of its own, that process grew to 11 GB while it translated the large soil shaders, and died.

## For others

- `look --settled` never takes the picture while light is still being gathered: "picture work" counts as late, though one ray in every pixel is meant to be enough.
- Painted texels cover every recorded place without named soils until its law is written for each pixel (`tools/build/law`); a place with its own law takes that instead.
- `near-crystal-soil` is 1904 lines against 1900 on pr/bones-2 itself (7155e2481).
