# Stars and black holes on the new engine's own page

Every NEW picture is the page itself, drawn by a processor. ORIGINAL left, NEW right.
Code: `cloud/look-stars`.

| View | Size of NEW | State |
|---|---|---|
| brown-dwarf | 480x270, enlarged | Bands, swirls, polar oval and aurora stand where the original has them. Worse: stair steps at this small size. The hue is orange-red, not wine red: it follows from the star's temperature and broad sodium and potassium lines, while the original's was a tint set by hand from memory. |
| sun-spots | 480x270, enlarged | The original's camera over a pair of spots. The spots are the newer irregular groups of stars-look-3: combed penumbrae, brown umbrae with bright dots, light bridges. Better than the original's two round spots. Worse: granules have less contrast. |
| sun-low | 480x270, enlarged | Low over the Sun. Spots foreshorten well. Worse: no red fringe of spicules at the horizon, near granules soft and too pale. |
| hole-thin-5 | 480x270, enlarged | Shape, bent far side, photon ring and brighter approaching side match, and the colours agree within a few percent where the light is alike. Worse: two stops too dark away from the core (a new meter for it is written, not yet drawn), blurred, no stars behind. |

## What stood in the way

- No star view could be drawn: every one asked for universe 0, which does not exist, or had no eye.
- `look --shot` did not hand `--within` to the opening of the page and gave up after 180 s.
- One shader held every kind of star and took more than 200 s to compile here. Each picture now compiles the kinds it shows (19 s for the brown dwarf with another page drawing beside it).
- A star that arrived after the first frame was never picked up, and was computed anew in every frame.
- Black holes were never drawn: the march of their disc had no caller.
- Software pictures had a half-size ghost of the scene over the top left quarter. The glare read a level through a view of two levels. Other subjects' pictures from before that mend may show it too.

- The Sun was exposed as a planet's ground is, at middle grey with its own colour called white. A shining body that fills the view more than any world now has its own film and meter.
- Spots were green: five single wavelengths a channel fell unevenly on the bands of titanium oxide. Each now stands for its slice of the curve.
- Penumbrae were grain: the original's laws want several rays in a pixel. The page now gathers eight, in bands of rows cut by a clock (aim 20 ms on a chip).

## Wanted from src/engine/render/picture

A hit that lets light through (gas of a disc, a corona) gets its own light averaged with its neighbours' until every pixel has had its ray, so gas looks blurred or blocky for a long time while a solid body is sharp at once. Its own light and share are known in every pixel, as for a solid hit: only what stands behind it and before it needs rays.

A processor spends most of a star or hole picture on the home galaxy round it: 370,000 to 440,000 far things in the bins, 4 to 5 s a frame, and after four minutes at 480x270 not yet one ray in every pixel.
