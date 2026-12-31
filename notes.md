# Stars and black holes on the new engine's own page

Every NEW picture is the page itself, drawn by a processor. ORIGINAL left, NEW right.
Code: `cloud/look-stars`.

| View | Size of NEW | State |
|---|---|---|
| brown-dwarf | 480x270, enlarged | Bands, swirls, polar oval and aurora stand where the original has them. Worse: stair steps at this small size. The hue is orange-red, not wine red: it follows from the star's temperature and broad sodium and potassium lines, while the original's was a tint set by hand from memory. |
| sun-spots | 480x270, enlarged | The original's camera over a pair of spots. The spots are the newer irregular groups of stars-look-3: combed penumbrae, brown umbrae with bright dots, light bridges. Better than the original's two round spots. Worse: granules have less contrast. |
| sun-low | 480x270, enlarged | Low over the Sun. The crimson fringe of spicules stands along the horizon, spots foreshorten with their threads, granules have dark lanes. Worse: the fringe is a little more purple than the original's, and the lanes are softer than its cracked pattern, which is closer to a real frame but less crisp. |
| hole-thin-5 | 480x270, enlarged | Holds beside the original: fine rings to the outer edge, both photon rings whole, a clean inner rim, brightness, beaming, orange, stars bent round it. Worse: the far right of the disc is a little dimmer, and a thin dark line crosses the left end of the lower arc. |
| hole-thin-30 | 480x270, enlarged | Holds beside the original in shape, light, colour and rings. Worse: a little softer (a quarter of the pixels), some grain in the lower left. |

| petrova (arc and seam, no original in the image branches to lay beside them) | 480x270 | The Petrova line on the page for the first time: the whole line towards the planet, and the stretch where veils begin. The design itself is untouched. The views from between the veils run the software browser out of memory (9.7 GB) and are not drawn yet. |
| young-jet | 480x270, one round of rays | A young star's jets on the page for the first time: the same solved flow as cloud/live-jets, in the one march, with its forked heads, bow shocks and inner knots, between the galaxy's own stars. The eye is not yet the original's: the jet leans the other way. Worse: too crimson (the original paled its lines by hand; here they follow the eye's cones, and need more dust before them), grain of one round, and black specks where faint stars stand in the gas. |

## Why the hole was a smear

Neither the rays of the disc, nor its stored detail, nor what is made of it: the disc came sharp out of its march. Its gas counts as see-through, and the shared picture averages the light of see-through hits between neighbours until each pixel has had its own ray. Gas that takes over half of the light behind it is now handed over as solid, and its own light stands in its own pixel at once.

## The stars behind the hole, and its film

The stars stand where their bent paths show them, two images each. Beside such a disc real stars are far too faint to see: as in the original they are laid in at an exposure of their own (their mean light 7.6 stops under middle grey). That is a free choice, not physics. So lifted, the brightest had more watts than a single float holds, which put black specks into the gas and upset the meter; they now stand just beyond the hole with the same light at the eye.
The film is the original's own curve (contrast 1.2, warm light deepened by the power 1.6, 6.5% spread by the lens), no longer a fit to it.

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

Black specks where a faint star stands in shining gas (young-jet), after the first round of rays: the pixel of the star shows no gas. They were not seen in the volume's own light.

A picture with any volume in it is sent one tile at a time, which leaves three of four cores of a processor idle. My drawings send a whole sweep at once (a change to the drawing copy alone): five times as fast, the same light.

A processor spends most of a star or hole picture on the home galaxy round it: 370,000 to 440,000 far things in the bins, 4 to 5 s a frame, and after four minutes at 480x270 not yet one ray in every pixel.
