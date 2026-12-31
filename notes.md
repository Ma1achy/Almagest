# Stars and black holes on the new engine's own page

Every NEW picture is the page itself, drawn by a processor. ORIGINAL left, NEW right.
Code: `cloud/look-stars`.

| View | Size of NEW | State |
|---|---|---|
| brown-dwarf | 480x270, enlarged | Bands, swirls, polar oval and aurora stand where the original has them. Worse: about 1.5 stops too bright, stair steps at this small size. The hue is orange-red, not wine red: it follows from the star's temperature and broad sodium and potassium lines, while the original's was a tint set by hand from memory. |

## What stood in the way

- No star view could be drawn: every one asked for universe 0, which does not exist, or had no eye.
- `look --shot` did not hand `--within` to the opening of the page and gave up after 180 s.
- One shader held every kind of star and took more than 200 s to compile here. Each picture now compiles the kinds it shows (19 s for the brown dwarf with another page drawing beside it).
- A star that arrived after the first frame was never picked up, and was computed anew in every frame.
- Black holes were never drawn: the march of their disc had no caller.
- Software pictures had a half-size ghost of the scene over the top left quarter. The glare read a level through a view of two levels. Other subjects' pictures from before that mend may show it too.

## For pr/bones-2

At 7a18f74e the shader "Surface vertex" does not parse in Chrome (`>>` beside `&`, `||` beside `&&` without parentheses), so no ground is drawn. Mended on `cloud/look-stars` in ba78e956, with a check in `validate:wgsl`. The ground pictures themselves were not looked at.
