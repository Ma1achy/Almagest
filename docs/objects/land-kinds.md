# Land kinds: materials, hot springs, forty lands and the biome table

23 Dec 2026. Job `land-kinds`. Code: `tools/objects/land-kinds/`, tests in its `tests/` (19, all pass, 3 s). Pictures: branch `cloud/land-kinds-images`. Read `terrain-shared.md` first.

**What to know first**

- The hot spring is rebuilt from causes: water cools as it runs off, each living mat holds its own range of temperature, and the pool's colour comes from water absorption over a real funnel, a pale shelf and yellow walls. Nothing is a painted ring.
- There is now one material system. A rock is a record: minerals, crystals, breaks, beds, holes, coats. One routine turns the record into height, colour and gloss from kilometres to a tenth of a millimetre.
- Ground is made in nested tiles. The material is asked again at every pixel at the pixel's own size, so nothing is a stretched or blurred picture.
- 24 lands on Earth-like worlds and 13 on other worlds, 6 kinds of hot-water ground, 16 material close-ups under two suns, 25 biomes on Earth-like worlds and 15 on others.
- **No photograph and no full paper could be opened.** The network allows search only. Shapes were judged against search summaries and memory. The side-by-side comparison that LOOK.md asks for is still owed.
- Nothing here has run on a graphics card. Costs are counts, or seconds on a shared 4-core machine.

**Labels.** SEARCH: read only as a search summary. PRIOR: memory. OURS: our choice. DERIVED: computed or tested here.

## 1. Tiles (`tiles.ts`)

Up to 17 square tiles stand round the viewer, each twice as wide as the last with the same number of cells. All workers run the same passes with a barrier between them:

1. **Broad shape**: the land gives its height without fine relief.
2. **Material relief**: the material adds its own height along the ground's normal. It now knows slope, hollows and the steepest rise nearby, read from pass 1 at any distance. That is how scree lies under cliffs, sand lies in hollows and soil lies on flats.
3. **Edges**: the outer 6 % of a tile goes over into the next, so there is no step (DERIVED, test: under 12 mm at 5 cm cells).
4. **Highest points** of blocks of 8 and 64 cells, so rays skip empty air. 25 to 60 steps a ray.
5. **Open sky**: eight horizons per second cell, near and far. It replaces random sampling for the light of the sky, so shade has no noise.

At a hit the material is asked again for colour, gloss and slope at the pixel's size. On walls the last stretch of the ray is walked against the material in space, so patterns are not drawn out down a face (DERIVED, test: a rock changes as fast up a wall as along it).

Overhangs (`solid`) change the clearance near the ground: slot canyon, arch, toadstools, tafoni, dead trees. In the engine they need a small distance brick in the octree cell they stand in, as `landforms-dry` says. **No second tree is needed.**

## 2. Materials (`matter.ts`, `light.ts`)

| Part of a record | What it does | Basis |
|---|---|---|
| Minerals by share | colour through ten visible bands, mixed by the Kubelka-Munk law | spectra typed from memory (PRIOR); names follow `planet-elements` |
| Crystals, mica flakes | cells in space, each one mineral, each with its own height and gloss | granite 5.5 mm, basalt 1.2 mm (PRIOR) |
| Roughness | height difference grows as distance to the 0.8 | roughness exponent of fracture faces (PRIOR, Bouchaud); DERIVED, test: within 0.68 to 0.92 |
| Breaks: block, sheet, column, curved chip | joints with open cracks, chipped corners, loose sheets, six-sided columns, glass chips with ripples | shapes PRIOR |
| Beds | thickness three to one, hard ones stand out, laminae, sloping laminae cut off by the next set | PRIOR |
| Holes | gas bubbles, solution pits, two sizes | PRIOR |
| Coats | rust along cracks, black varnish and dirt, lichen discs of four kinds | thin-coat absorption; amounts OURS |
| Wet | darker by R / (1.777 (1 - R) + R), and a mirror film | Angstrom 1925 (PRIOR) |

Loose ground: stones in halving size classes, ripples as wave packets that fork and end (after Tricard and others 2019, PRIOR), mud that splits again and again, soil crumbs, snow with sun cups, banded ice, salt with thrust rims, sulphur crust.

**Same brightness at every distance** (DERIVED, test). The test first failed: cracks grew wider with pixel size without growing fainter, which darkened slate and granite by up to a third in the middle distance. Now granite is 0.213 to 0.220 from half a millimetre to half a metre, basalt 0.090 to 0.098, sandstone 0.356 to 0.373, slate 0.180 to 0.196.

## 3. Hot water (`makers/land/land-kinds/lands/springs.ts`, `springs2.ts`)

| Piece | Rule | Source |
|---|---|---|
| Mats | none above about 74 C; yellow to 61, orange 67 to 48, rust 56 to 40, brown 47 to 30, green under 37 | photosynthesis ends near 72 C (SEARCH, USGS); yellow near 74, orange near 65 (SEARCH, Smithsonian); the cooler ranges PRIOR |
| Cooling | exponential with distance from the pool, slower inside a thread of run-off | OURS |
| Water | absorption 0.005 to 0.5 per m from blue to red; a little scattering by fine silica | Pope and Fry 1997 (PRIOR) |
| Pool | 76 m wide, 16 m deep in the picture; the real one is about 50 m deep (SEARCH). Under 10 m the colour hardly changes | SEARCH, OURS |
| Lime steps | water about 71 to 73 C at the mouth, pools 30 to 62 C, far slope 28 to 30 C | SEARCH, Fouke and others 2000 |
| Sinter | cracked sheets with beads of 3 to 40 mm, thicker where water splashes and dries | sinter columns to 10 cm (SEARCH); sizes OURS |
| Steam | a density grid with the sun's way through it, and two finer octaves along the ray | leaning, rolls and thinning OURS |

Turquoise appears only where white sinter lies under one to three metres of water, as in real blue pools. Yellow walls turn it green.

## 4. Lands

Shapes are functions of place and seed. Six use a map worn by the river law of `planet-land` (`carve.ts`, 4 to 8 s for 384 to 512 cells a side).

| Land | Process and numbers | State | Main fault left |
|---|---|---|---|
| Limestone pavement | slabs 1 to 5 m2, clefts to 0.8 m wide and 2 m deep (SEARCH, Burren Geopark) | good | far hill built of even steps |
| Table mountain (tepui) | quartzite cliffs of several hundred metres, cloud at the foot (SEARCH) | good | no waterfalls |
| Tidal flat | creeks at five sizes joining the next larger | good | some creeks close into rings |
| String bog | ridges 2 to 3 m wide, under 1 m high, across the slope (SEARCH) | good | bushes too plain |
| Cenote | shaft 60 m wide, water 14 m down, over 25 m deep (SEARCH) | good | crowns are lumps |
| Mud volcanoes | cones under 3 m (SEARCH) | good | mouths small |
| Dry valley | trough with hanging ice, frost polygons | good | glaciers lack crevasses |
| Stone circles | rings 3 to 5 m wide, to 0.5 m high (PRIOR; Kessler and Werner 2003, SEARCH) | good | rings touch everywhere |
| Moraine and kettle lakes | buried ice leaves round ponds | good | one water level |
| Column coast | columns 0.5 m wide, stepped tops | good | sides streaked by lichen colour |
| Chalk coast | arch, stacks, flint lines | good | no surf |
| Slot canyon | 0.5 to 3 m wide, light traced between walls | first | noisy; no clear sun shaft |
| Inselbergs | domes over 30 m high, hundreds wide (SEARCH) | good | trees are lumps |
| Toadstools | hard blocks shelter soft clay | good | necks too smooth in shade |
| Tafoni | hollows 0.2 to 1.5 m wide | first | hollows have flat faces |
| Star dunes | arms at 32 to 33 degrees, 95 to 185 m high | good | plain sand far off |
| Fairy circles | 2 to 12 m wide, evenly spread (SEARCH) | good | grass is dots |
| Salt flat | polygons 1.7 m wide (SEARCH, Lasser 2023) | good | |
| Desert pavement | one layer of varnished stones on dust | good | |
| Painted hills | tilted beds, seven clays | good | |
| Gypsum dunes | ridges with damp flats | good | |
| Hills of one range | see section 5 | good | crag walls plain |
| Europa ridges | pairs, 60 to 230 m high; real ones 100 to 300 m (SEARCH) | good | |
| Enceladus stripes | cracks 500 m deep, curtains of vapour | first | curtains in blocks |
| Io | plains, scarps, lava pit with red apron | good | |
| Titan, ground and valleys | round ice cobbles; worn valleys with dark beds | good | valley threads one cell wide |
| Triton | dimples 30 to 40 km wide, 47 km apart (SEARCH, Schenk and Jackson) | first | dimples hard to read |
| Pluto, cells and blades | cells 24 km wide; blades 3.6 km apart, 430 m high (PRIOR) | good, first | |
| Venus, tesserae and domes | crossed folds; domes 25 km wide, 750 m high (SEARCH) | good | little contrast in the haze |
| Mars, polar layers | 4 to 34 m layers | good | |
| Mars, spiders | webs tens to hundreds of metres wide (SEARCH) | first | arms too even |
| Mars, chaos | blocks about 4 km wide | good | walls bare |

"Good" means we would name it at a glance. No outsider has judged any, and none is called finished.

New against the older documents: 20 of the Earth-like ones. Salt flat, moraine lakes, star dunes and sea stacks were there and are redone. The off-Earth kinds all had first versions elsewhere except the Venus and Titan ground views; ours use the shared materials.

## 5. Biomes (`biomes.ts`)

Each biome is a soft box in temperature, dryness, season, standing water, slope, salt, soil depth, sand, limestone, heat from below and ice supply. A place belongs a little to several. The strongest three are drawn, and noise of many sizes moves the borders, so they run in tongues.

- **Dryness** is rain over what the air could take up, with the UNEP classes 0.05, 0.20, 0.50, 0.65 (SEARCH). The first version paired them with Holdridge's simple rule, which made cold inland climates too wet: a test for steppe caught it. Take-up now follows Thornthwaite 1948 (PRIOR).
- **Star colour** changes leaves: under a cool red star they are drawn nearly black (idea of Kiang and others 2007, PRIOR). Nobody has seen such life.
- 25 biomes for worlds like ours, 15 for others, chosen by temperature, pressure and the ices present.
- Tests: 12 known climates fall where they should; every biome is the strongest somewhere; shares sum to one; fewer than 1 % of small steps in climate change the shares by more than 0.3.

`biomes-wet-side` and `biomes-dry-side` show one range from two sides: rain forest, cloud forest, crag and snow, then dry hills and stone desert. `biomes-red-star` is the first view under a 3200 K star.

## 6. Cost

COSTTABLE

**For the live renderer** (counts, no timings): the coarse tiles are functions of place and seed, so they are made in the background as `planet-speed` does. Tiles with cells under about 5 cm are the live part: they move with the viewer and only new rows are made.

| Item | Amount |
|---|---|
| Kept per cell | broad height 16 bit, full height 16 bit, open sky 8 bit on every fourth cell: 4.25 bytes; highest points add 0.07 |
| One tile of 2048 x 2048 | 18 MB full, about 5.5 MB if only the third in sight is kept |
| 12 tiles in sight | about 65 MB |
| One pixel | about 30 to 60 height reads for the view, as many for the sun, then five asks of the material: one for colour, four for slope |
| Saving to try first | take slope from the tile where a cell is smaller than a pixel: one ask in place of five |
| Steam | grid of 128 x 128 x 32 with two numbers: 2 MB at 16 bit; up to 56 steps a covered pixel, two noise values each. At half size with reprojection a quarter of that |

## 7. What we must build

| Piece | Exists | Missing | Needed at | Cheapest good version |
|---|---|---|---|---|
| Material table | `ROCK`, `blend` | upload: about 64 numbers a rock | all | colour, roughness, beds only |
| Pattern library | `lib.ts`, integer hashes | WGSL copy; same numbers by test | under 5 km | cells and noise |
| Tile maker | `tiles.ts` | compute passes, moving rows | all | broad height and one material pass |
| Water light | tables of 64 by 3 | a texture; the bed ray | under 2 km | one colour from depth |
| Biome shares | `biomes.ts` | stored in land maps, three strongest a texel | all | two strongest |
| Overhangs | closed forms | distance brick in an octree cell | under 2 km | height only |
| Steam | grid | reprojection | under 1 km | grid without fine octaves |

Build order: pattern library with a number-for-number test against `lib.ts`; tile maker; materials; biome shares in the land maps; water; overhangs; steam.

**Plants** are stand-ins (lumps, blades, bushes). `cloud/living-ground` owns them; the biome table gives it cover shares of trees, shrubs, grass and moss.

## 8. Rounds

ROUNDS

## 9. What still gives it away

GIVEAWAY

## 10. Not opened, and downloads to ask for

Refused: en.wikipedia.org, commons and upload.wikimedia.org, arxiv.org, usgs.gov, speclab.cr.usgs.gov, nps.gov, images-api.nasa.gov, api.crossref.org. Wanted: those, plus montana.edu (Nugent, Shaw and Vollmer 2015, measured mat spectra) and the USGS spectral library, which would replace the mineral and mat colours typed from memory.

## 11. Sources read as search summaries

Pool colours: Nugent, Shaw, Vollmer 2015 (Applied Optics 54, B128); USGS Yellowstone Volcano Observatory on the photosynthetic fringe and on pool colour; Smithsonian on Grand Prismatic; NPS thermophile table. Sinter: GNS atlas 2019 (10.21420/BQDR-XQ16), El Tatio and Rotokawa studies. Lime: Fouke and others 2000, Angel Terrace facies. Pavement: Burren Geopark sheet 11; Goldie 1981 through the Scottish Geology Trust. Tepui, cenote, mud volcano, bornhardt: encyclopaedia pages. Stone circles: Kessler and Werner 2003 (UCSC news). Fairy circles: PMC3384657, PMC4625006. Patterned fen: MNFI, Maine Natural Areas Program. Europa: PMC9018861, EGU24-11349. Triton: Schenk and Jackson 1993 (NTRS 19930068198). Spiders: JPL PIA21258. Climate classes: UNEP aridity classes; Whittaker and Holdridge summaries.
