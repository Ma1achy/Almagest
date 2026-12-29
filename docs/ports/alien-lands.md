# Alien worlds, lands and skies: what came from where

Imagined worlds. Nobody meets one who does not ask for it by name: a world is a record, `alienWorld({ id, cam })` of `src/makers/alien/worlds.ts`, and its land carries the maker's name.

| Old branch | What | Old language | How it comes over |
|---|---|---|---|
| wild-worlds | nine worlds: limn, tethra, dyad, halyard, mere, salina, ebb, nox, aloft | TypeScript, drawn by a Rust tracer; air in Python | makers whole (`src/makers/alien/old/wild-worlds`); the tracer's laws for its materials line by line (`src/makers/craft/laid/dress.wgsl`) |
| alien-lands | six worlds, the eclipse meadow, the great forest by day and night, the fungus wood, a log at night, the belt of floating land | TypeScript | makers whole (`old/alien-lands`, `old/life-core`, `old/living-ground`) |
| studio-worlds | thirty places, each one idea | TypeScript; its sky pictures as well | makers whole (`old/studio-worlds`); what hangs in the sky becomes bodies and rings of the engine |
| studio-life | fifteen places of things that are no beasts | TypeScript on other-life's kit, drawn by a tracer of its own | makers whole (`old/studio-life`, `old/other-life`); its laws of substances line by line (`src/makers/alien/stuff.ts`, `src/makers/craft/laid/stuff.wgsl`) |
| sky-islands | the Sundered Table: second pass of floating land | Rust | its maker whole (`old/sky-islands/core`, asked by `src/makers/alien/sky-isles.ts`): rock, roots, vines, bridges, birds as shapes; its trees and small plants by name and place; place `table` with seven pictures |
| sea-islands | islands that float: quills, pumice, peat, one old animal | Rust (planet-ocean) | its maker whole (`src/makers/alien-seas/core/planet-ocean/src/isle`, asked by `src/makers/alien-seas/isles.ts`), kind `sea-isle`; ground law `src/makers/craft/laid/isle.wgsl`; places `isle-*`, twenty views |
| rock-world | nine places in dense dark air | Rust and TypeScript | maker whole (`old/rock-world/core`, kind `rock-place`, by the lane Creatures); world, air and the ground round the places here: `dark-1` to `dark-9` |
| cloud-life | its sky | Python and Rust | not yet |

## How a place gets into the engine

The old makers fill one `Scene`: meshes, materials, copies, lamps, fog. The engine's copy of that kit (`old/living-ground/kit.ts`) only listens where the engine has a maker of its own: ground, water, trees and solids of rock are told, not made.

| Part of a scene | In the engine |
|---|---|
| ground, water | a piece of placed land (`src/makers/alien/ground.ts`, `src/makers/ground/makers.ts`): height and colour at a point by the old functions |
| trees | the tree kind and the far wood (`src/makers/alien/stems.ts`) |
| rock that stands, balls, arches, foam | cut from its field at four levels (`src/makers/alien/maker.ts`) |
| everything else that stands or hangs | laid scenes (`src/makers/craft/laid`), kind `alien-things` |
| fog, falling water, the even mist of a view | the mist in the march of the air (`src/engine/surface/mist.ts`) |
| lamps | small lamps of things (`src/engine/surface/lamps.ts`); nothing throws a shadow from them |
| suns, giant, rings, globe | spheres and rings of the world's scene, where the old picture has them |

Cameras of the old pictures are kept in `src/makers/alien/views.json`, made by `tools/alien/views.ts`.

## Unlike the old pictures

- Haze is one kind of grain a world, thinning as the engine's haze does; the old air had two layers of their own heights.
- Lamps throw no shadows. The sun view (`src/engine/light`) holds one source, and its rays are parallel.
- Of the lamps the 64 that give the eye most light air and mist; faces take up to 256.
- Lamps light the air and mist without anything in their way (`lamps_air`, `mist_walk` in `engine/body/shaders/mist.wgsl`): one turn of the light, as the old program had it.
- Shadows of things on ground, water, mist and the air near the eye come from the sun view (`src/engine/body/thingsun.ts`), of the strongest sun alone and out to 1 km from the eye. The old programs asked every sun and any distance.
- Of the brood of lamps in one picture the 256 that count most are lit; far ones stand together.

- Clear bodies of studio-life (wax, brine, ice, jelly) are not seen through: what comes back out of them is told beforehand. Their light would need the way through them, front to back, which a picture made of nearest faces does not have.
- Soap films are seen through, up to three over each other in a pixel (`src/engine/surface/see-film.wgsl`), and have their colours for the way they are looked at. What lies behind one is dimmed by a twentieth in all colours alike. They throw no shadow.
- Clouds that studio-life strewed as many puffs are one body of mist each.
- The cloud of aloft is missing: it was a picture made by giant-descent, which is not in the engine yet. Halyard's deck is the old law as a kind of mist (`deck`).
- Ebb has two places, at ebb and at flood (`flood`); the sea does not move between them. The level of the sea is the globe's own zero, in the pages, the waves and the depth of water alike; a tide needs it as a number of the moment in all three.
- The nine worlds from orbit have the old globes' land, seas and colours (`src/makers/alien/globe.ts`); their clouds are the engine's.
- Water takes light as its maker said (`Planet.takes`); what it throws back is the engine's.
- Dark places: glows of the melt send light to all sides, not to one; the heat view and the sound view come with the creatures' lane (`exp/port-creatures`, `src/engine/camera/senses`).
- Heat shimmer is missing. The old program bent the eye's ray step by step over the melt, up to 100 steps. Here things are drawn by their corners, which no ray reaches: it would be a pass over the finished picture that shifts what is seen low over melt, by the same law of the air's index.
- What stands under water is seen from above it (`src/engine/surface/under.wgsl`), on every world with water: dimmed as the sea's bed is, along the straight ray. Its place is not shifted by the bend at the surface.
- Round the sea islands the water lies quiet behind them, with their trail of film, and foams at the lip of the bench and at the shore (`kinds/planet/living/shaders/rims.wgsl`, the old law; how far a place is from the shore line follows from its depth). The waves themselves are the engine's.
- Sea islands stand at rest and do not ride the swell. Their ground lies in the pages of the globe, up to 1.2 m under their shapes; an island that rises 1 to 3 m would come off it. It takes ground that is drawn with the shapes alone, and new sun views in every picture.
- Sundered Table: the wooded land below differs by up to 20 m in its valleys from the old program's, and so 52 of 12,458 trees; wasm's sines end in other figures and erosion makes much of it. All on the rocks is the same.
- Sundered Table: colours of rock and roots stand in the corners of their shapes, so nothing finer than a triangle is seen; cloud is a few dozen bodies in place of a grid; its trees are the engine's own of the same kinds and ages.
- Light through leaves, glass and water onto the ground is missing, as it was in most old pictures.

## Lamps that throw shadows

Not built. What the old pictures show and what it would take:

- The dark places have no other light than their melt. In the pictures of the builders, the vent and the cliff it comes from one side: each crystal and stone is bright toward the melt and nearly black behind, and the ground before the vent lies in the shade of what stands on it. Here the melt lights all faces turned to it, so those shades are missing.
- Glowing plants, fungi and lanterns of the other places are small and many. Their old light was worked out with one turn and shadows by rays; one sees it under caps and on trunks. This matters less.
- It would take a depth picture for each lamp that matters: a cube of six faces, or two half balls. Four lamps with 512 x 512 texels a face are 25 MB, drawn when a lamp or a thing near it moves. The light of things has room for one more texture array (16 are allowed, 8 used). The spheres' trace, which draws ground, water and mist, has none left once the cloud ports are in: the faces would have to go into the array of the sun view as further layers, with their numbers in the shared tables beside its own.
- Melt that runs as a stream is many lamps. The host already joins them by how much light they give the eye (`lamps.ts`); the four strongest groups would have shadows, the rest none.
- The depth pictures can be drawn by `shade.wgsl` with another projection.

## Proof

`tests/unit/alien-places.test.ts` holds heights, colours, things, suns and air to numbers of the old programs (`alien-places.old.json`).

## How long a scene takes to make

On the test Mac with other work running beside it, so by half too long at least. In the page a scene is made in a worker. Nothing was done about it yet.

| Place | s |
|---|---|
| limn wide, eye, close | 15.5, 10.7, 29 |
| tethra wide | 58 |
| dyad wide, eye, close | 27, 4.3, 14 |
| halyard wide; aloft eye; flood | 12; 1.6; 1.8 |
| sel, vesper, lyre, rove, pane, keel | 2.7, 6.1, 67, 2.0, 2.9, 7.1 (the old program itself, node) |
| umbra, floor by day, by night, fungus, patch | 4.7, 22, 6.9, 2.1, 1.6 (the old program itself, node) |
| studio-worlds | sizzle 8.7, staylight 27, clerel 2.4, most others under 1 |
| studio-life | sawtooth 51, upfall 25 to 58, unfrozen 8 to 17, falsefloor 14, foamcoast 11, drycharge 10, swing 5 to 11, settling 4 to 6, dawnplain 5, setting 4, longday 2.5, glide 1.8, duskhills 0.5 to 1.2 |
| table wide | 46 with four threads in the old program; here, with one, 142 to 343 in the tests |
| isle-* | all twenty together 152 with the old program's threads |
| dark-* | 44 to 110 in the tests; dark-1 and dark-3 not timed apart |

## Lands met on generated worlds

A generated world carries imagined life when the universe's setting `imagined` is above 0 and the world's own draw is under it (`src/universe/common.ts`). Its planet's record then has the seed (`Planet.imagined`). Without that seed nothing below is asked, and the world is the same to the last bit.

- **Which land.** `src/makers/alien/wild/needs.ts` has the needs of each land as ranges: warmth and light of the star, pull, air, warmth and wetness of the place, whether one face stays to the star, two suns, a shore. `landOf` (`claim.ts`) keeps the lands whose needs the world meets and draws one by the seed, rather one whose living light is near what all life of the world has in common (`src/makers/alien/kin.ts`, shared with the seas). About half of all worlds with leaves meet none, and there nothing alien grows. No world is named in the code.
- **What the seed moves.** Planet: which land, how much of the fit ground it holds, how thick it stands, the colour of its soil, the pigments that the star asks for. Terrain: patches of some 1 to 1000 km, and districts of two sister species. Species: a small step from the old maker's plan by the old maker's own rule (`kin`, 0.16 and 0.34), borne by this world's pull (`limits`). Single plant: one of six grown forms of its kind, with size, turn, lean, girth and tint of its own.
- **The plans** are what the old makers sowed in their own places, read off by `tools/alien/lands.mjs` into `lands.json`. The spars of Sel are glass and no plan of a plant: `form.ts` stands them as the old picture did.
- **Where.** The kind `alien-wild` lies on the ground's own causes (`grownCell`), not on a named place, so sea life may live on the same world. Ordinary trees and plants give way by `claim`; some lands leave most of them (`displaces`), as their old pictures had common wood and grass between their own kinds.
- **The light.** Where one face stays to the star, the lands of dusk stand only in the ring where it is low, others only where it is up. Leaves that turn to one light (Limn, Dyad) are grown for it and turned to where it stands from there; on a world with days, to its noon.
- **Bookmarks** of such worlds bring `imagined` in their system's record; the universe's own setting stays as it is.

`src/makers/alien/wild/tell.ts` says for a search which land a body would have and finds a place on it.

Places to look at, by their ids: `land-wild-fungi`, `land-wild-roofs`, `land-wild-lamps`. `tools/alien/worlds.ts` counts which worlds carry what.

What is not there: the cords of Lyre's gorges, Rove's reed mats, Pane's glass plain, Halyard's kites, Keel's gas bags, the walls of Vesper's crowns, the table of islands and the dark places. They are made with their own ground or by a maker that takes seconds for one place. Halyard, Mere and Nox have needs, but no generated world has a ground of theirs yet. Animals of these lands do not come with them.
