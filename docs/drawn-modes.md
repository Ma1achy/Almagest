# Drawn modes: the same scene, put down by hand

Status: design, 24 December 2026. Nothing is built yet. MEASURED = taken from the scans or the code. ESTIMATE = not measured.
Nothing here picks a winner. Part 5 says which studies decide.

## 1. In short

- A drawn mode is a way of **drawing the engine's own scene**. It has no galaxy generator, no second tree and no second light.
- **Things decide where a mark sits. Light only decides how many marks are kept.** A mark hangs from a star, a point on an arm, a dust lane, a patch of ground or a limb, and moves with it.
- Every mark has a fixed place in one order of importance. More light, or a closer eye, only adds marks. Less only takes the last ones away. So nothing is dealt again when the camera moves.
- The owner's drawings are used first. New marks are made only where no drawing exists, from habits measured in the scans, and are labelled as made.
- Paper, medium, pen weight, colour plate and wobble are settings of **one** display stage. Off leaves every pixel as it was.

This is also how nebulae were drawn before photography. Herschel measured a few conspicuous stars, hung a net of triangles on them and filled in the cloud between (28). Mason in 1839 set a "groundwork of stars" first, then lines of equal brightness, then the tone (29). Anchors, contours, tone: the same three layers as below.

## 2. How the scene becomes marks

### 2.1 What a mark is

| Part | Comes from | Changes when |
|---|---|---|
| Anchor: frame, address, place in that frame | the thing's own record (`Item.at`, `frame`, `seed` in the module design) | the thing moves |
| Rank, 0 to 1 | even-spaced order inside its parent cell, from the seed | never |
| Drawing | which scan or made mark, from the seed and the kind of thing | never |
| Direction | the thing: arm, orbit, slope, wind, axis | the thing turns |
| Size on the page | pen weight, with a small share of nearness | smoothly |
| Ink | colour plate from the band's legend | band or plate changes |

### 2.2 How many are kept

1. The engine's light, after its own exposure and tone curve, is averaged over small cells of the page. That gives the **wanted cover**: the share of page that should be mark.
2. The anchors that fall in each cell are counted with the area each would cover. That gives the **possible cover**.
3. Wanted divided by possible is a cutoff. Marks with a rank under it are drawn. Marks close to it are drawn part-grown.

Since stars and gas are seeded from the engine's own light, the possible cover already looks like the galaxy; the cutoff mostly bends it to the tone curve and empties the dust lanes.

**Zoom.** Each anchor cell has eight (volume) or four (surface) children, and a parent's anchors are among its children's. As a cell grows on the page the next anchors enter at the end of the order. Page spacing stays the same at every distance, with no upper limit on zoom.

**Coming and going.** Three ways will be compared: grow from a point, fade, or draw along the stroke from its start.

### 2.3 The four carriers

| Carrier | For | Anchors | Marks |
|---|---|---|---|
| **Points** | stars, clusters, far galaxies, lensed images | the star catalogue and records | dots, knots, drawn stars, whole drawn galaxies |
| **Volume** | discs, bulges, nebulae, cloud, dark matter | points drawn from the light records; octree cells for what has no record | dots, pieces, short strokes |
| **Surface** | planets, land, water, rock, rings | grid of the body's own faces, split four ways | hatching, contour strokes, dots |
| **Curve** | arms, dust lanes, jets, shells, limbs, coasts, ridges, trunks | a line in the thing's frame | the owner's long strokes, pen lines |

A limb or outline depends on the eye, so it cannot be anchored to one place. Its wobble is read from the place on the body under the line, or from the page along its length. Both have a known fault (sliding, or crawling), so this is a study.

### 2.4 Which way is ink: a real conflict

The owner's drawings put **ink where there is light**: a star is a black dot. The new wish is **bare paper for the brightest parts**. Both are right, in different traditions: the observer's negative and the illustrator's drawing. My proposal, to be tested:

- **The rule belongs to the thing, not to the picture.** What shines in space (stars, gas, galaxies, jets) is drawn in ink. What is lit (planet, land, cloud, water, leaf) is left bare in light and hatched in shade.
- On black card and chalkboard the mark is light for both. There is no conflict there.
- **Flying from sky to ground nothing flips.** Each thing keeps its rule. Stars go out one by one as the sky brightens, because the sky's light lowers their cutoff.
- The open case is a **night sky over land** on paper: black star dots on white, or a hatched sky with stars left bare. Both will be drawn.
- **Accepted (24 December):** `by thing` is the default. `polarity` stays a setting (`by thing`, `ink is light`, `paper is light`).

**What "tone is right" means.** Wanted cover = 0.92 x L for `ink is light`, 0.92 x (1 - L) for `paper is light`, with L the engine's displayed luminance as a share of white, sRGB-coded. Measured on the finished page as cover averaged over 24 px squares at 1080 lines; the error is the RMS of drawn minus wanted. Target 0.05 (ESTIMATE). Outlines are not counted, and are listed.

### 2.5 Tone, line and light together

- **Light stays the engine's.** Low suns, deep shadow and shadowed haze arrive through its picture. The stage does not relight.
- **Four steps of dark, as in Hertzmann and Zorin (9):** bare, one direction, crossed, dense. A thin bare rim is kept along a near edge where it passes in front of something dark.
- **Shadow is a direction as well as a tone:** cast shadow gets its own hatch angle, along the ground away from the sun.
- **Haze takes ink away** with distance, so far ridges are a few broken lines. Sun shafts are gaps in the haze's marks.
- **Lines are the fewest that explain the shape:** limb and outline first, then ridges and valleys. Suggestive contours are only tried in the study.

## 3. What draws each thing

| Thing | Marks | Source |
|---|---|---|
| Galaxy face-on | dots by star record; long strokes on arms; core drawing | star catalogue, arm curves of the galaxy record |
| Galaxy edge-on | the same anchors, seen on edge; the lane left bare or hatched along the plane | the same; dust record and light through it |
| Dust lanes | gap in the dots, plus strokes along the lane | dust map ridge, transmittance |
| Nebula | equal-brightness lines (Mason), stipple between, knots at fronts | region records, light on the page |
| Star field | dots by brightness; drawn stars for the few brightest | star catalogue |
| Merger | same anchors, carried by the merger's own map; strokes along tails | records with the deformation |
| Lensed arcs | the source's marks sent through the lens; owner's arc drawings where they fit | lens equation, galaxy records |
| Black hole disc | strokes along the orbits, denser on the approaching side; shadow left empty | disc record, light on the page |
| Jet | bundle along the axis, knots, the owner's spring | jet record |
| Planet | limb; hatching along parallels; crossed at night | body record, distance, light |
| Rings | long concentric strokes, broken in the planet's shadow | ring record |
| Land | contour or slope strokes, ridge lines, dots for sand | `land.height`, light |
| Water | short level strokes along crests; glint left bare; shore line | `water.level`, `water.flow`, light |
| Cloud | scalloped upper edge, level strokes below | cloud volume, light |
| Plants | leaf-mass outlines only where depth jumps; trunk strokes; leaves near by | plant records, distance |
| Dark matter | no light of its own: dotted equal-density lines, labelled as not seen | mass terms (`weighs`) |
| Another wavelength | same anchors, different cutoffs and inks | the band's own light and legend |

A thing with no form yet uses the volume or surface carrier on the engine's picture. It says so on screen.

## 4. Inputs, place in the frame, cost

**One input contract**, used by the studies (made by hand) and later by the engine (its own data):

| Input | Exists at `f055b478a`? |
|---|---|
| Light on the page, after telescope, before display | yes, `telescope.result` |
| Star and light records: place, size, light, component, seed | yes, 64-byte records |
| Distance of the first solid thing | **only for planets**: `layer distance`, r32float, km |
| Surface direction (normal) | **no**; from distance, or `Matter.n` after H7 |
| Which thing is in a pixel | **no**; `seen_what` after H7 |
| Where light and dust sit along the ray | in the march's planes; to be confirmed when wiring |
| Arm, lane, jet, shell curves | from the galaxy record on the processor |

**Place:** stage 10, in the display's place. The present code calls the display from two graphs and also directly for detector-only frames, and film has its own path; all must be covered. One wish for the module design: an optional `marks` entry on a kind, giving anchor curves. It would live in the kind's folder, with no host edited.

**Cost, all ESTIMATES at 1080 lines:**

| | |
|---|---|
| Passes | 6: page cells, project and count, cutoff, order, marks, paper |
| Marks | up to 260,000 anchors looked at, 20,000 to 80,000 drawn |
| Memory | 8 MB anchors, 6 MB drawings (counted from the sheets), 16 MB ink page |
| March steps | none added. The engine may even march coarser, since the page reads cell means |

## 4a. What step H7 must give

Sizes are of the full picture. "Planned" means the module design already has it as wanted here.

| Buffer | Format | Holds | Written by | |
|---|---|---|---|---|
| `seen_dist` | `r32float` | metres along the ray, 0 = nothing (`dist_hard`) | See | planned |
| `seen_what` | `rg32uint` | item 24 bits, cover 8, uv 2 x 16 | See | planned |
| `seen_shape` | `rg16snorm` | direction of the surface, folded to an octahedron, on the **eye's axes**, and **averaged over about 8 pixels of ground**. The finest bumps would make hatching shake | Matter | **new** |
| `seen_shares` | `rg8unorm` | r: share of the pixel's light that is the thing's **own** (lava, star, lamp, hot ground), before any light is lost on the way. g: share of the **direct** light that arrives (shadow and slope to the sun together) | Matter with Light | **new** |
| soft distance word | `r32uint`, `dist.wgsl` | place of the light, of its dust, nebula bit; with its `DistScale` a tile | far and near volumes | planned |
| light on the page | as today | after the telescope, before display | telescope | exists |

- **Cost of the two new ones:** 6 bytes a pixel, 12 MB at 1080 lines (counted). Matter with Light then writes 4 storage textures, which is the portable limit. If one is taken by then, `seen_shares` can go into the spare half of a `rgba16float` light plane. They are made **only while a drawn mode is on**; otherwise one texel.
- **All need `TEXTURE_BINDING`**, read by `textureLoad`. No filtering is asked for.
- **Why `own`:** the ink rule belongs to the thing, but a lava lake is lit rock and glowing rock at once. A share a pixel settles it: ink = own part drawn as light, the rest as shade.
- **Why `direct`:** the picture alone cannot tell dark rock in sun from pale rock in shadow, and only the second is hatched as shadow.
- **From the records, by item:** the row must lead to its kind, its frame, its seed, and, if the kind has them, anchor curves (`marks`). `item` must stay the same number for the same thing from frame to frame, or be paired with the address.
- **Not asked for:** motion vectors, past frames, curvature (worked out from `seen_shape`), or anchors from `uv`. 16 bits over the face of an Earth is about 150 m, so ground anchors are found from the body's own pages.

## 5. The studies

Three scenes from one contract: **G** a galaxy with dust, **P** a planet with a day side, **L** land with water and trees under a low sun. The scenes are stand-ins for the engine's data, for the study only.

| | Study | Rivals |
|---|---|---|
| S1 | Where marks live | page-fixed (baseline, expected to swim), whole-image shift, solid self-similar pattern, record anchors |
| S2 | Tone in space | random order, even order, equal-brightness lines plus dots |
| S3 | Tone on surfaces | parallels, slope, main curvature, one fixed slant, contour lines |
| S4 | Lines | outline only; plus ridges and valleys; plus suggestive contours |
| S5 | Wobble of outlines | from the page, from the body, half and half |
| S6 | Coming and going | grow, fade, draw along |
| S7 | Ink direction | the three settings of 2.4, on G and P, and night over L |
| S8 | Medium | ink, chalk, sepia wash, white ink, coloured pencil, engraved line; grain fixed to the page or to the mark |

**Crossing cases,** where both ink rules meet, drawn in S7: a crescent planet on a star field; a nebula behind a dark horizon; a lit moon in a glowing gas cloud; a black hole's disc; a lava lake at night. The nebula in S2 shows its three layers one by one: anchor stars, lines of equal brightness, tone.

**Judged by:** a full-size still (would you believe a person drew it); an orbit and a zoom as frames in a row; tone error; share of ink that appears or vanishes between frames beyond what the anchors' own motion explains; marks drawn.

### 5.1 What they showed

| | Chosen | Figures |
|---|---|---|
| S1 | Seats on the thing itself | Ink that comes or goes, 1 degree of orbit / 3 % of zoom: seats 0.044 / 0.076; solid pattern 0.080 / 0.098; page 0.245 / 0.343; whole shift 0.293 / 0.343 |
| S2 | Even order | Tone error is alike (chance 0.050, woven 0.045, even 0.051), but only the even order has the spacing of the hand (1.6 to 1.8; hand 1.5 to 2.0 in open patches; chance 1.0) |
| S3 | Parallels on a ball, run of the slope on land | Tone error 0.032 to 0.036 for all; chosen by eye |
| S4 | Outline and ridges | By eye; suggestive contours are fussy on rough ground |
| S5 | **Not compared** | Built one way only: the wobble belongs to the body |
| S6 | Grow | 0.076; fade 0.072; draw along 0.083. Fading leaves grey ghosts, so growing wins at almost the same figure |
| S7 | By thing | What shines by itself in space is ink; what is lit is bare in light. A solid thing's own glow (lava) stays bare or takes the one colour |
| S8 | All kept | Chalk needed its own hand: 6 |

### 5.2 Land on an ink budget

Hatching every surface made nothing the subject. Now light is bare paper, and ink goes in this order: the one dark mass, shade near by, edges, shade far off. Shade stops with distance, strokes get shorter and thinner, far hills are outline only, water is a few level lines near its edge, the sky has cloud undersides only. The share of the page that is ink is solved for the frame (one setting from sparse to full, 6 to 10.5 % by a low sun, middle by default; edges cost what they cost and shade gives way).

## 6. The modes

| Mode | Paper | Marks |
|---|---|---|
| **Ink** | cream | black fineliner; the owner's scans |
| **Chalk** | board | the side of the stick over what is lit, the point for edges, dust rubbed into the hollows; shadow is the bare board |
| **Observer** (sepia) | warm rag paper | stipple and pen over two or three flat washes with darker rims; inspired by nineteenth-century plates |
| **White ink** | black card | gel pen: solid, few sizes, no wash; also what observers use today (30) |
| **Pencil** | white | graphite: half pressure, layers add up, never black, soft grain, a little rubbed dust |
| **Coloured pencil** | cream | three colours that mean something: ochre for old stars and sunlit ground, blue for young stars and shade, rose for glowing gas |
| **Watercolour** | white, taped rim | 6.2; in the stage |
| **Pencil and watercolour** | white | 6.2; in the stage |
| **Oil** | primed cloth | broken colour in four coats, 6.3; in the stage for galaxies, 6.4 |
| Engraved (trial) | white | parallel lines that swell with tone |

Ink, sepia and chalk keep the first engine's colour plate of fifteen inks. In other bands the inks are the nearest to the band's own legend.

### 6.0 Dots stay dots

Light asks for a cover; dots give all of it up to 0.45 of the page (0.30 in dry media) and ever less beyond, 0.72 (0.50) at most (`dotted` in `tone.ts`, the same in `cells.wgsl`). Solid black belongs to the heart's scribble and the pen, not to dots. Taken from the good drawings: of their inked squares 90 % are at most 0.57 full and 97 % at most 0.77. Without the ceiling a picture with hard light in the arms filled 132 squares of 2,457 and hid the pen line; the size of the dots was the same (median 1.6 pixels).

Marks are sized by the height of the page, `penOf`, so they keep their share of it at every pixel ratio. Below 730 lines the finest would be under 1.6 pixels and stay at 1.6; there are then fewer of them for the same cover.

### 6.0a Lines: the first engine's, or grown

Ink and chalk draw with the first engine's line work (`lines: 'scans'`, `linesOf`): the owner's scanned long strokes as ribbons along arms, spurs, rings, dust wisps, streams, tails and jets; beads and spurs of a stroke as marks of their own; pen hatching along the dust lanes, with dots standing back beside them. They are made once, face on, and looked at from every side, as the first engine's page had it (`lineWorld`); its older lines for a disc on edge were off there and are not laid. Its text stands whole in `drawn/first` and gives its old numbers bit for bit (`first-engine.test.ts`). `engine/drawn/first/scene.ts` feeds it our galaxy: our arm angles, spurs, bar, jet axis, stream orbits and tail. `lines: 'grown'` gives the lines of the learned hand, which the other media keep.

**The owner's drawings, placed** (`engine/drawn/first/placed.ts`; picks and matrices by the first engine's own `parts.ts`, with its old numbers): a drawn core in place of the scribbled one, a nuclear spiral where it is asked for, a drawn bar and ring where our galaxy has them. `sketch: 'arms'` lays drawn arms in place of the strokes, `'whole'` a whole sketched galaxy of our kind, rewound to our pitch, `'envelope'` a halo or disc sketch round it. A drawing lies on our disc, warp and all; a core and a smooth sketch face the reader and flatten as the disc is tipped. A drawn arm is the owner's line unbent: as in the first engine it lies beside the galaxy's own arm, at the angle it had there, and neither follows the other. The ring stands at our ring. Today's dashes still fill a bar, for the drawn bar is an outline. 

**Beside and before a galaxy.** Dwarf satellites get the owner's sketches of small galaxies (`engine/drawn/first/sky.ts` picks them), each where our record has its stars. Shells get the first engine's strokes (`engine/drawn/first/shells.ts`), one pair of edges a shell, darkest where the eye grazes it. While the instrument's own setting has a satellite's trail or cosmic rays (`artefactMode`), their dots are drawn too (`engine/drawn/first/lens-marks.ts`), nailed to the page; the trail lies on the line of the engine's light. The first engine's page switched five old stand-ins off (`page-overrides.ts`, last lines: `lens`, `shells`, `trails`, `arrow`, `bubbles`), so its placed drawings of lensed arcs, shells, trails, the arrow and bubbles are not laid here.

**Its page, whole** (`first/whole/`, `engine/drawn/first/page.ts`, `engine/drawn/first/page-picture.ts`, `page-worker.ts`). A scene that is opened while ink or chalk is on is drawn by the first engine's own program: its galaxies, mergers with their torn stars, shells, lone stars, stars beside a galaxy, lenses. Each scene of its list gets its own preset with our seed (`presetOf`); what the visitor has changed since then is laid over it (`TOLD`). It is framed as it was, 84 px a unit on a plate of 800 (`pageFraming`); a change of look moves nobody. `dots: 'light'` keeps to this engine's own galaxy, and a drawing that is only switched on over a photograph starts there. Wherever there is a lens the page draws it, for a ring is lost behind a full galaxy. The page is made in a worker for one turn of the eye. Its dots hang at their own depth and its lines in the disc, so that it turns with the galaxy until the next one is there; a merger, a star and a lens hang before the reader. Until the first one is there the sheet is bare. A merger's stars pull on one another, which the first engine's card did at once and a processor does in a quarter of a minute: for our scenes the end of each run is kept (`public/drawn/mergers.bin`, made by `tools/drawn/keep-mergers.ts`; make it again when a merger's preset changes). Where a page had each group of stars in an ink of its own (`plates: 'colour'`, our `colour`), it has them here, on paper and on the board (`engine/drawn/first/whole/palette.ts`).

**The star field** (`starField` in `anchors.ts`). Where our own galaxy is drawn, some 9,000 of its old stars' places stand whatever the light there, as many at each distance as a disc has stars. Counted with `tools/drawn/by-radius.ts`: of 100 dots the first engine had 35 beyond two scale lengths, ours by light alone 11, the star field 32.

**Galaxies in a scene, and mergers** (`engine/drawn/first/tide.ts`): every disc has its own lines. Its tide's law stays: a stroke thins as it is stretched and is torn at 1.8 times its length. The tide itself is this engine's, the one that carries light and dots. Where the accepted look leaves discs whole, the lines lie on the whole disc and an arm's long stroke is drawn once more where the tide has taken it out: the tail.

**Its dots** (`dots: 'first'`, `engine/drawn/first/dots.ts`): 9500 marks for a galaxy, dealt by chance, whatever the light; old stars fine, young ones large, a drawn star among every few, knots and sparkles on the arms. Their places are this engine's anchors. Off by default: dots then follow the picture's light.

**Slipped plates** (`slip: true`, `engine/drawn/first/plates.ts`): cyan, magenta and yellow printed a little out of register under the key ink, with its offsets and strengths. They are laid from the finished ink page, not mark by mark, so where marks overlap a plate is a little paler than it was. Its colour plate is `colour`.

Told differently from the first engine: a stroke's length and the dots' distance from a lane are measured in space, not on the page, so that turning the galaxy re-deals nothing; the dots inside a pen drawing are round, not scans.

### 6.0b Files

`export.ts`: `svgFile(await stage.svgJob(params, camera, settings))` gives an SVG of 200 mm for pen plotters, one group a pen, told from the marks by the processor's twin and written by the first engine's maker; a wide page is cut to its middle square. `gifFile` films the ink of a page that is moved between frames (`stage.inkPixels`). Both makers give their old bytes (`drawn-export.test.ts`). Paper grain, and in dry media the paper's tooth, are not in the files. The buttons are the interface's.

### 6.1 Dry media

A mark is pressure, not colour. Pressures add up on the page, and at the end the tooth of the paper decides what sticks. So one pass of the side leaves a grain, a second closes it, and a rub fills the hollows (`dry.ts`; the same sum in `page.wgsl`).

### 6.2 Washes

Transparent layers over bare paper, light to dark. The edge of a layer is a line of equal darkness of the scene, shaken by noise that belongs to the thing, so it moves with the thing. Rims darken where dry, vanish where wet; pigment settles in the hollows; darks drift between indigo and violet. Stars come in three steps: a tinted speck, a pale one, and bare paper for the brightest.

**On the card** (`washes.ts`, `wash.wgsl`): softening at half and quarter size, darkness once a pixel together with noise hung on the galaxy's plane (8 bytes a pixel), and one full-screen pass of up to seven layers. Not a pixel twin of the study. The last layer must not end at the night's own darkness: its edge then draws a net over the whole sky.

**The key** (`key.ts`, `key.wgsl`): every drawn mode works from the same prepared picture. Faint light is lifted, black becomes indigo, arms and lanes are set off against their surroundings (power 4.5, at most 2.6 times), and points far above what is round them are taken out and kept beside the picture.

**Chalk's side strokes in the stage:** 130 arcs round the disc and one along each fine arm line, as ribbons in space; pressure follows the picture's light at the stroke's middle. The processor twin draws them too.

### 6.3 Dabs

Opaque strokes on the same ranked anchors, three sizes, large first. Each is one clean colour: the picture's colour under it, leaned warm, rose, cool or green. The four leanings add up to nothing and none changes lightness, so any wavelength view keeps its colours on average. Light keeps its order but starts at a dark, slightly cool grey instead of black.

Sizes and colours are measured on eight paintings by Claude Monet (National Gallery of Art, Washington, open access, 1873 to 1903). The pictures were for study only and are not in this repository. The size meter was tried on strokes of known size: it reads 0.5 to 0.67 of the true size, corrected by the middle factor (1.56 wide, 1.94 long), so single sizes may be off by a quarter.

| | Range over the eight |
|---|---|
| Width of a dab | 4.5 to 8.1 mm; 0.5 to 1.1 % of the picture's height |
| Length to width | 2.7 to 5.0 |
| Within 25 degrees of level | 49 to 77 % of the marked grain, but 11 % on the cathedral front, where 66 % stands upright |
| Spread inside a hand's breadth, Lab | lightness 3.6 to 9.6, green to rose 2.4 to 9.3, blue to yellow 3.1 to 10.4 |
| Darkest eighth of the paint | L 28 to 58; the very darkest L 20 to 48: never black |
| Colours one stroke width apart (details 7 cm wide) | difference 1.5 to 2.6 in calm water and sky, 5 to 12 elsewhere (Lab); lightness is about half of it. Of coloured pairs, 2 to 35 % lie on opposite sides of the mean hue: neighbours are mostly kin, and true opposites are the accent |
| Layer below showing through | 0.5 to 1 % in calm water, 12 to 39 % elsewhere: upper strokes are half dry and catch only the raised threads (0.4 to 0.7 mm apart) |

So a dab leans less where nothing happens, and in busy places a third or more of the upper dabs are dry and broken towards their end. The threads are finer than a pixel on most screens; what is seen is the raggedness.

**Spread of widths:** inside one painting, tile by tile (3 cm), the wide places (90 %) are 2.4 to 3.9 times as wide as the narrow ones (10 %). A made picture of one single width reads 1.5, so part of that is the meter. Hence four coats, not one brush.

| Coat | Length x width at 560 lines | Laid over | |
|---|---|---|---|
| 1 stain | 58 x 18 | 2.6 | thin, under everything, colour of the masses |
| 2 stroke | 27 x 8 | 1.35 x how much happens there | form turns here; calm sky and water get a fifth |
| 3 touch | 14 x 4.4 | 0.7 x the same | the subject only; some half dry |
| 4 light | 18 x 5.6 | 0.3 on the lights | thick, few, along the edge of the light |

### 6.4 Oil in the engine

One more mode of the same stage (`oil.ts`, `oil.wgsl`). A stroke is a **record** made once: place, way it runs, rank, size, number, coat; 48 bytes, sorted in the worker by coat and rank, so that who lies on whom never changes. Strokes turn to run along light where light has a clear way (an arm, a lane), take their colour along their own length and never across, and are smaller and more where there is form. The sky's strokes are seats for this view only. Small far things get one dab each, of their own size, way and colour (`things.wgsl`).

| Cost | |
|---|---|
| Records looked at | 168,253 for the spiral, at any size of the page: they do not grow with pixels. A compute pass tests each once and lists those that will be seen; only these reach the vertex stage |
| Strokes painted | not known yet for this version: the last count, 3,600 to 7,200 with 5.5 to 6.8 layers, is older |
| Memory at 3024 x 1890 | 8 MB records, 57 MB paint and height, 46 MB key (from the formats) |
| Time | **not known**: no run on a chip yet |

### 6.5 Pencil illustrations, and watercolour on top

"Pencil" is the drawing alone, "Pencil and watercolour" the same drawing with colour over it (`pencil.ts`, `pencil.wgsl`). Light is bare paper: shade is drawn, not light.

- **Lead.** Strokes are ribbons that add up in one channel. Pressure swells and lifts along each; a light touch catches only the peaks of the paper; a rubbed tone fills the hollows. No stroke lies on itself.
- **Hatching.** Seats on the disc's plane (three layers, each at one angle to the way things turn), on the sky (two), and on spheres near by (three, round the pole and across it). As many as the page has room for; the picture's shade decides which are kept, and a stroke fades where it runs into light, so arms stay clean.
- **Outlines.** An arm is about 80 strokes, none the whole of it. A sphere's limb is 24 strokes that belong to the outline, plus four light circles that found it.
- **Small marks.** Each far thing the picture shows is drawn from how it looks: dot, ring, cross, wound arms, or a lens from its edge.
- **Colour.** Four thin washes: the thing's own hue, its shade, what glows, and a loose one behind that fades out to paper. Each is shifted off the drawing by a few units and leaves dry places.

**Outline rule** (the owner's): the shape comes first. Strokes at an outline lie along it as it is seen in this frame, and nothing sticks out by more than about a third of a stroke's width. A little wobble is good, saw teeth are not.

**Not there:** the engine has no black hole yet, so the hole's rings wait. Strokes of a farther ball are not hidden by a nearer one. Ridges and trunks have no outlines. **No picture of this version has been seen.** It type checks, our checker reads its shaders, and a test device checks what each pass binds (`drawn-stage.test.ts`).

**Counted on the test device**, a spiral at 45 degrees with all of it wanted:

| | 960 x 600 | 3024 x 1890 |
|---|---|---|
| Seats of hatching | 12,040 | 11,469 |
| Paths | 189 | 189 |
| Squares for small marks, three strokes each | 5,130 | 5,040 |
| Corners the vertex stage works on | 723,000 | 701,000 |
| Groups of 64 pixels in compute passes | 34,000 | 339,000 |
| Memory of the stage | 28 MB | 214 MB |

Strokes do not grow with pixels, for they keep their share of the page; softening, colour and paper do. Memory at 3024 x 1890 for the others: oil 209 MB, watercolour 223, ink and chalk 149 (with 24,000 anchors; the engine's 160,000 add about 5, and 8 more for oil). Time on a chip is not known.

What each pass costs at most stands in `gpu-work.json`. While a frame is slow, each goes to the card in a submit of its own.

## 7. The hand, measured

From the present sheets (MEASURED, 499 dots and 54 clean single strokes):

| Habit | 10 % / middle / 90 % | Used for |
|---|---|---|
| Dot length to width | 1.11 / 1.39 / 2.16, all directions equally | made dots are never circles |
| Dot size, cell px | 5.2 / 8.6 / 19 | a few big ones among many small |
| Line width, px | 2.0 / 3.0 / 4.0 | one pen |
| Width change along a line | 14 % / 27 % / 46 % | |
| Start against middle | 0.67 / 1.04 / 1.78 | presses down, |
| End against middle | 0.44 / 0.62 / 1.0 | then lifts |
| Wander off a smooth curve, in line widths | 0.06 / 0.12 / 0.45 | small: the hand is steady |

**Weak:** the cut-outs are small. Lines are 2 to 4 px wide, so speed, pressure and tremor cannot be read; some strokes were cut and straightened, which also touches the start and end figures. At least 9 dots touch their cell edge, and several knots and stroke ends are cut flat. Page scans fix this.

**Far galaxies** (study only so far): the owner's whole drawings, single galaxies, placed in the sky. PL-5 and its kind (OM, PL: two galaxies pulling at each other) are kept for places where the engine really has an interacting pair far away; they are not used for single ones.

### 7.1 The hand, learned from the full scans

27 sheets and two doodle pages, photographed at about 2.9 pixels a point: 1021 strokes, 43 rings, 1689 dots, 58 patches (MEASURED). Sheet 18 is left out: the owner struck it out.

| Habit | 10 % / middle / 90 % |
|---|---|
| Pen width, points (pixels) | 1.00 / 1.85 / 2.98 (2.9 / 5.4 / 8.6) |
| Length in widths | 4.6 / 10.2 / 39 |
| Shake off a smooth curve, in widths | 0.02 / 0.06 / 0.30 |
| Width change along a line | 0.07 / 0.16 / 0.33 |
| Start, end against middle | 0.76 / 1.05 / 1.43; 0.47 / 0.72 / 1.03 |
| Dot size, points; long to wide | 2.2 / 4.0 / 7.5; 1.10 / 1.33 / 2.13 |
| Evenness of dots | 1.5 to 2.0 in open patches, 1.2 to 1.5 in graded and dense ones |

They go together: longer and more bent strokes shake more (0.41, 0.57); a heavy start goes with a heavy end (0.36).

**Grown marks** begin from one real row of this table, moved part of the way toward a second one like it, so the habits stay together. They are never the same twice, are seeded by the thing they belong to, and are labelled as grown in the data. About a third of the dots are the owner's own (setting `own`, 0.35), dealt so that none comes back near itself.

**Blind test:** a judge that sees only the outline is right in 69 % of strokes and 66 % of dots (500 each; guessing is 50 %). With camera grain and ink depth left in, it tells nearly all apart, but by the camera and not by the hand.

**New marks** (water, rock, leaf, cloud, limb, flame, letters) are made from these figures, live in their own folder with `made: true` and a note of how, and never enter the owner's sheets.

## 8. Scan intake

A tool that runs on any page scan, ready before the pages come. Files are untrusted: read only, `python3 -I`, decoded with size limits, nothing in them is run. The old cleaning scripts are read, never run.

1. **Page:** find the sheet, turn it straight, keep the original scale (dots per inch from the file, or a known size).
2. **Light:** fit the bare paper as a smooth field, divide it out. Work in **ink density** (minus log of the light sent back), not black and white, so weak ink and pooling stay.
3. **Marks:** ink from paper by two thresholds with a joined grow; keep the soft edge. Touching marks are split only where a neck is narrow; doubtful ones go to a list for the eye.
4. **Strokes:** centre line, width and density every pixel along it; crossings joined by straightest continuation. **Pressure** is read from width and density together. **Speed** only as a likely order (light, thin and smooth = fast), marked as inferred.
5. **Sort:** by size, length, bend, crossings and holes into dot, dash, stroke, cross, star, ring, spiral, cloud, whole galaxy; printed page labels if there are any. A contact sheet for checking.
6. **Save:** each mark at full size with density, centre line, page, place and scale. Old numbers map to new marks where they match, so old choices survive.
7. **Tests:** pages made from known marks with stains, slant and shadow; count, width and density must come back within stated errors.

## 9. Research

R = read in the main parts. P = partly read. S = search summary or abstract only. Not one of these was judged from its pictures.

| # | Source | | What I take |
|---|---|---|---|
| 1 | Johansen, surface-stable fractal dithering: shader text | P | dot layers nest in powers of two; the finest quarter fades; spacing from the smaller stretch |
| 2 | the same, its questions page | R | squashed dots, clumps at shallow angles, dots need 2 px: so draw whole marks at anchors, not a cut pattern |
| 3 | Pranckevicius, the same on a small device | R | what each step costs; stretch may be found once a patch |
| 4 | Pope on Obra Dinn (translated copy) | R | page shift and sphere hold only for turning; drawing at double size removes most moire |
| 5 | Praun et al., Real-Time Hatching | R | the **nesting rule**; pick the best of many trial strokes; cross only in darks |
| 6 | Webb et al., Fine Tone Control | S | tone by number of strokes, not by grey |
| 7 | Winkenbach and Salesin 1994, 1996 | S | density held against perspective |
| 8 | Salisbury et al., interactive pen and ink | P | strokes in order of importance; a stroke is tone and texture at once; outlines only for hard things |
| 9 | Hertzmann and Zorin, smooth surfaces | P | bare, single, crossed, dense; bare rim at overlaps; stop a hatch when it bends too far |
| 10 | Judd et al., apparent ridges | P | lines where the seen bend peaks; every line kind needs a threshold |
| 11 | Cole et al., how well line drawings show shape | P | good lines come within 5 degrees of shading on half the shapes and fail on smooth blobs: lines alone cannot carry a galaxy or cloud |
| 12 | DeCarlo et al., suggestive contours | S | trial in S4 |
| 13 | Kalnins et al., coherent silhouettes | P | the conflict of page length against staying on the body; the mix in S5 |
| 14 | Benard et al., self-similar line maps | P | line texture that zooms for ever; blending contrasty patterns blurs them |
| 15 | Benard et al., active strokes | S | tracking needs memory between frames; avoided at first |
| 16 | Benard et al., dynamic solid textures | S | solid pattern with endless zoom, rival in S1 |
| 17 | Kass and Pesare, coherent noise | S | noise carried by motion; needs past frames |
| 18 | Kopf et al., recursive Wang tiles | S | even dots in an order that zooms without end |
| 19 | Szecsi et al., recursive tonal maps | S | nesting that repeats itself |
| 20 | Meier, painterly rendering | P | strokes as particles on things, looks read from pictures: the base of part 2 |
| 21 | Lu et al., stippled volumes | S | dots from volume strength and gradient |
| 22 | Deussen and Strothotte, trees | P | leaf outlines only where depth jumps; far trees grow simple by themselves |
| 23 | Coconu et al., landscapes | P | leaves gathered into masses with their own direction |
| 24 | Curtis et al., watercolour | P | darker rims by flow to the edge; grains settle in the paper's hollows |
| 25 | Rudolf et al., wax crayon | P | paper as height; contact by pressure |
| 26 | Whited et al., Paperman | R | carry the paper grain with the thing, plus a separate "boil" amount |
| 27 | Liu et al., Neural Strokes | R | thickness follows bend, depth and shade; smooth the wobble along a line |
| 28 | Nasim on Herschel's drawings | P | landmarks first, net of triangles, then cloud |
| 29 | Mason's nebulae (modern study) | P | lines of equal brightness, 1839 |
| 30 | Sky at Night, how to sketch | R | white gel pen on black, brightest stars first |
| 31 | Astronomy columns on eyepiece sketching | S | stump for glow, dots for half-seen stars, eraser for dark lanes |
| 32 | Trouvelot's pastels | S | rich pastel, smudged for thin light |
| 33 | Ostromoukhov, facial engraving | S | swelling parallel lines bent to the form |
| 34 | Spider-Verse line work (interview and tool notes) | P | lines and hatching attached to lights as well as to forms |
| 35 | Mundaun, pencilled game | S | scans at full size; its maker found straight lines show every warp |
| 36 | Heckel, Moebius-style post effect | R | simple edges plus page stripes: the baseline of S1 and S4 |
| 37 | Guptill and others on pen values | S | dots nearer for dark, solid black kept for the last step |
| 38 | Motomura, Guilty Gear Xrd | S | two or three flat tones with steered thresholds |

**Thin or missing.** I could not open the survey of coherence in stylised animation, the coherent-noise and stipple-by-example papers, the hardware charcoal paper, Nasim's book or the Guilty Gear slides. Nothing I read says how Rosse's own plates were cut, beyond a review calling his Whirlpool a mezzotint, so `Observer` is inspired by the period, not a copy. No source on ink pooling or tremor was found; those come from the scans. The dithering shader is under MPL 2.0: I use the idea, no code.

## 10. Tests of the first working stage

Same seed, same marks · a mark's page place equals its anchor's projection, on every frame of an orbit · tone within the stated error · drawn set at one light level is part of the set at the next · zoom only adds in order · off gives the same bytes, both graphs and detector-only frames · made marks and scans never mix.

They run on a TypeScript twin. The shader is only claimed as checked if it has been run in software drawing and compared.

## 11. Known limits

- Fading things (nebula, cloud) have no lasting anchors of their own. Octree cells give them some, but gas that flows will drag or drop marks.
- Tone by number of marks is coarse in small dark places; part-grown marks only soften that.
- Ink marks laid over a moving picture keep the page still. If paper grain bites into chalk, either the grain or the bite must move (S8).
- Lens images multiply anchors; near a caustic a mark must stretch, split or be dropped.
