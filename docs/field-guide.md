# The guide that fills with photographs

24 December 2026. Code: `src/guide/`. Tools and the page to try: `tools/guide/` (`npx vite`, then `/tools/guide/`). Tests: `tests/unit/guide/`. Pictures: branch `cloud/field-guide-images`. No engine file was changed; `cloud/names-and-search` is merged in for names, numbers and system records.

**Labels.** MEASURED, COUNTED: by our tools. JUDGED: by fresh readers, language models that saw nothing but the text. SEARCH: known only from a search result. OURS: our choice. STAND-IN: made up here until the real thing can be read. ESTIMATE: not measured.

**Two large caveats.** (1) The worlds, animals and peoples it was tested on are stand-ins; real records must be fitted to them (section 9). (2) No web page could be opened from this machine. Every source, for astronomy and for play, is SEARCH. The astronomy facts need one reading against their pages before they are shown as knowledge.

## 1. In short

- **Five layers, one kind of page:** 67 real kinds (known science, a source for each sentence); a star's system; places and weather of a world; its life; its people. A designed guide is the same record as plain JSON (`designed.ts`, `designs/dark-basin.json`).
- **The engine is asked, not a recogniser.** Nine numbers for each thing in the frame decide whether a picture counts and what it teaches.
- **One good picture opens a page and makes it whole enough to read.** Later pictures add a line each: near, by night, moving, in another band, beside something of known size, at the right moment, measured.
- **Words come from about 1,550 written shapes, not a model.** The same seed gives the same letters, whatever order things were found in.
- **Nothing is owed:** no points, count, percentage, streak or lock. The guide can be turned off and then does nothing.
- **What hides stays hidden:** no empty page, no hint, no missing number, and a still picture of it answers what a stone answers.

## 2. The record (`record.ts`)

`Guide`: id, layer, parent (guide and page), version, seed, pages. `Page`: id (address; never changes with words or order), kind, group, name, people's own name, `truth` (`known` or `made`), facts, handwritten `lines`, rule, moment, hides, hints, size.

`Fact`: key, plain values, `odd` (0 usual, 1 hardly ever), `needs` (the reading that teaches it), `why` (a cause the record really holds). **A page holds facts and never sentences.** `faults(guide)` checks any guide, generated or designed.

| Layer | From | What is made here |
|---|---|---|
| Universe | fixed list, `kinds.json` | nothing |
| System | `systemOf` (names branch) | year, pull, sun in the sky, steps between orbits, by arithmetic. **Belts are ours:** the record has none |
| World | maps of the world | the finder (section 5) |
| Life | species records | plain names from what one sees first |
| People | a people's record, a dated list of deeds | pages of things to be seen: home, food ground, way, tool, graves, gathering, up to six remains of history |

## 3. What the engine must answer (`seen.ts`)

For each thing in the picture just taken (`Sight`): address; pixels where it is what one sees; width of their box; pixels it would have with nothing before it; blur; light; signal over noise; distance; what it is doing. For the picture: moment, band, size, world seconds it spans, what was measured.

| Counts when | Number (OURS) |
|---|---|
| Large enough | a share of the picture's height by page: 2 to 15 %; at least 60 pixels |
| Free enough | 30 % of it is not hidden or cut off |
| Sharp enough | blur under a fifth of its size |
| Lit | mean light 1.2 to 98.5 % of full |
| A point (a star) | signal 5 times the noise, nothing else |
| Moments (transit, nova, sunset) | it is doing it |
| Things that hide | the picture also proves life: movement, sound, or its own heat |

The rule uses shares of the picture, so a larger screen changes nothing (tested).

**Cost, only when the shutter closes (ESTIMATE, counts, not timings).** One extra target of 32-bit item numbers at half size: 1512 x 945 = 1.43 million texels, 5.7 MB, given back afterwards. One count pass: 1.43 million reads and 5 atomic operations each (count and box), about 7 million. Some 100 rows are read back, 4 KB. Unhidden size comes from the item's bounds, blur from lens and motion, light from the picture's own pyramid, doings from the plan. Points need no pass: their light is in the record. A volume writes its number where it gives most of the light; the march must keep that one number for each pixel. **Nothing is spent on frames that are not taken.**

## 4. Readings

| Reading | Earned by |
|---|---|
| plain | the first good picture in visible light, or in the only band where it can be told |
| near | fills 40 % of the height, very sharp |
| scale | beside a page already found, as far away, within 40 times its size |
| night | its sun is down |
| motion | an eighth of its period in one long exposure, or between two pictures |
| moment | its own: moult, dance, flower, eruption, transit, sun in line with a hall |
| infrared, ultraviolet, xray, radio, sound | a picture in that band |
| measure | anything measured in it |

Infrared alone opens a page with its name and one line of heat; its colours stay unknown until it is seen in visible light. A better picture is offered as plate, never swapped in unasked.

## 5. Places (`layers/places.ts`)

37 finders read the maps (height, water, flow, warmth, rain, ice, sunlight; craters, vents, arches, storms) and each gives the best of its kind with its measure: highest fall, crater in a crater, broken shore, only thawed ground, edge of the rain, place where the planet stands half over the horizon. **How unusual** a measure is comes from `norms.json`: what 600 other worlds have. Up to seven are kept, one of a family, apart from each other; a dull world gets one or two, never padding. Weather and sky add up to three.

For peoples the same is done from history: founding, moved town, bridge, wall, great work, drowned or burnt or silted places, quarry, canal, the last street.

**JUDGED, 100 unpicked worlds, first version:** want to go to 24, perhaps 30, no 46; about half could be swapped; 18 were only "a basin and a peak". After that: 11 new finders, a peak or basin only when it is out of the common, reasons that tell what a visitor would meet. COUNTED before and after, 4,647 worlds: same list by chance 5.0 to 2.5 %; half or more in common 18.9 to 9.7 %. The new version was not judged again. Small ice moons are still much alike.

## 6. Words (`text/`)

1. **Choose:** the two or three most unusual facts at first sight, one for each later reading, a second only if rare.
2. **Order:** what one sees, what it is, what follows.
3. **Say:** 280 kinds of fact, some 1,400 shapes: sentences, parts that can be joined, notes, words to a "you". 49 pairs of fact and cause have some 150 sentences of their own; "because" between two ready clauses always sounded like a machine. Numbers keep two figures and take human measure.
4. **Do not repeat:** the whole guide is written once in its own order, with a memory of shapes, openings and joins. A page shows the parts its pictures have earned. So the words never depend on the visitor's path.

Voices, as data: **field naturalist** (default), **astronomer's log** (notes), **traveller** (speaks to you). `Writer` is the only door: `page(id)` and `beside(id, other)`; another maker can stand behind it.

**Meaning of keys.** A cause may only be said if the record carries it, but its key has a fixed sense written in the bank: `horns` because `fights` means fights over mates; `fan` because `flag` means a sign to its own kind. Whoever writes records must mean that.

JUDGED, each time by readers who had not seen it before:

| Round | Pages | Style | Truth against the record |
|---|---|---|---|
| 1 | 210, and 115 with records | 40 good, 110 acceptable, 60 bad | 39 with an invention, 20 with an error |
| 2 | 210, and 120 | 48 good, 100 acceptable, 62 bad | 12 and 11 |
| 3 | 120, both together | 32 printable as they are, 64 plain or stiff, 24 with a fault | included in the 24 |

**So one page in five still had a fault, and only about a quarter are good.** The faults named in round 3 were mended, but not judged again; expect new ones. About a quarter of pages feel like a copy of another: long nights, suns, places of noon, arches. Readers tire first of "here", of the lines on weight, and of "on the mean". Better words need more *kinds* of fact from the records, not more shapes. The traveller and the log were read by the first two truth judges only.

MEASURED: the module with words and facts is 33 KB packed. A system with all its maps, pages and words takes 215 ms on one cloud core, nearly all of it stand-in maps.

## 7. What it gives away, and what it keeps

**Empty pages** are the visitor's choice: none, blank frames (usual), or one hint (`Follow the water.`). Hidden things have no empty page and nobody is told that one is missing. A guide says "Every page of this guide is open" without counting hidden ones; that sentence is no proof that none are left.

**Keeping** (`keep.ts`): one entry in the browser's storage for each universe, about 130 bytes a page found: name, readings, moment, plate's album number, thing it is set beside, note. No text, no pictures. If a record changes, a find whose page is gone stays under its old name (`lost`). Export and import join two files and lose nothing; files from strangers are checked field by field. A friend's picture opens the page as theirs and teaches only the plain part, until one takes it oneself.

## 8. Numbers, 1,000 systems as they come

COUNTED, 7 star families in their order in one galaxy, 4,647 planets and moons.

| Guide | How many | Pages: tenth, middle, ninetieth, most |
|---|---|---|
| System | 1,000 | 2, 5, 13, 30 |
| World | 4,647 | 1, 3, 8, 10 |
| Life | 14 | 16, 20, 25, 26 |
| People | 0 | tested on 12 others, 9 to 13 |

- **A visit:** 0.4, 1.2, 2.7, at most 5.7 hours. ESTIMATE from guessed minutes for each page (1.5 to 5); nobody was timed.
- **Alike:** two systems have the very same list in 0.4 %, half or more in common in 37 %. Within one system 5.8 % of first paragraphs stand there twice, mostly dusk, dust and long night. Across all systems 64 % of place and weather paragraphs occur more than once: a visitor of hundreds of worlds will notice.
- **Never found** (made-up visitor, guessed chances): things that hide 88 %, water 45 %, air 40 %, weather and moments 36 %, rings and belts 32 %. The causes are chosen: no hint, wrong element, wrong hour. For moments the "go to the next" of clock.md is the cure; for what hides there should be none.
- **Life is in 14 of 1,000 systems and people in about 1 in 1,000 or fewer.** With the names branch's rates most visitors would never open the last two layers. That is a choice for the owner.
- **Real kinds:** 16 of 67 can be told today from the star and nebula records. Galaxy forms, lenses, jets and moments need the kinds to name themselves in `Sight.kinds`.

## 9. What must still be joined

| Piece | Now | Needed |
|---|---|---|
| World state, maps | STAND-IN `standin/world.ts`, `land.ts` | planet record and its maps as `Ground`. At 160 x 80 cells falls and arches are drawn by chance, not found |
| Species | STAND-IN `standin/life.ts`, laws and words of `creature-generator` | its records; they are Rust today |
| Peoples | STAND-IN `standin/folk.ts`, field names of `makers/made/old/settlements/people.ts` | that record as it is, and its chronicle |
| World atlas, other peoples | branches hold only a beginning | nothing to read yet |
| Camera | `tools/guide/scene.ts` | item numbers from the engine |
| Keys and pads | read directly on the test page | actions of `controls` |
| Album, drawn looks | small stand-ins on the test page | `picture-codes` album; the shared pencil |

Touch, mouse and keyboard were driven by script; a real pad was not at hand.

## 10. What can be remixed

`kinds.json` rows; the bank (a fact with its shapes can be lent to any layer); voices; finders with their norms; designed guides (any page can be moved to another guide, its seed follows its id). One-offs: the list of real kinds, and the drawings of the test page.

## 11. A name

Ten ideas: **Wayleaf**, Lantern Slides, Daybook, Margin, Halftone, Commonplace, Night Garden, Fieldglass, Small Hours, Plate Book. Favourite: **Wayleaf**, a leaf picked up along the way; each page is one. One web search showed no app or game of that name; that is not a legal check.

## 12. What makes it a pleasure, what makes it a chore

All SEARCH. Strength is our reading of them.

| # | Source | Taken |
|---|---|---|
| 1 | [Ryan, Rigby, Przybylski 2006](https://doi.org/10.1007/s11031-006-9051-8) | choice and growing skill carry enjoyment; no assigned targets |
| 2 | [Deci, Koestner, Ryan 1999](https://pubmed.ncbi.nlm.nih.gov/10589297/) | rewards for doing a thing can lower the wish to do it |
| 3 | [Cameron, Pierce and later](https://pmc.ncbi.nlm.nih.gov/articles/PMC2731358) | **disputes 2:** so "no points" is a mood we choose, not a law |
| 4 | [Mekler and others 2017](https://edoc.unibas.ch/29200) | points brought more pictures tagged, not more pleasure |
| 5 | [Learning games, pooled, 2023](https://link.springer.com/article/10.1007/s11423-023-10337-7) | **against us:** a small good effect of game elements in teaching |
| 6 | [Streaks removed on GitHub](https://arxiv.org/abs/2006.02371) | counters bend what people do around the counter |
| 7 | [Silverman, Barasch 2023](https://udspace.udel.edu/items/42ce576b-8e1f-429a-8541-e29e48dbcfbb) | never show a gap or a lapse |
| 8 | [Etkin 2016](https://scholars.duke.edu/publication/1134328) | measuring a pastime gives more of it and less joy |
| 9 | [Reimann and others 2025](https://experts.arizona.edu/en/publications/seeking-structure-in-collections-desire-for-control-motivates-eng/) | small clear sets pull, vast ones do not |
| 10 | [Kivetz and others 2006](https://business.columbia.edu/faculty/research/goal-gradient-hypothesis-resurrected-purchase-acceleration-illusionary-goal) | progress bars are pressure |
| 11 | [Kidd, Hayden 2015](https://pmc.ncbi.nlm.nih.gov/articles/PMC4635443) | a little known makes one want the rest: the readings |
| 12 | [Diehl and others 2016](https://www.apa.org/news/press/releases/2016/06/picture-enjoy) | taking pictures adds joy unless the camera gets in the way |
| 13 | [Barasch and others 2018](https://ideas.repec.org/a/oup/jconrs/v44y2018i6p1220-1237..html) | private first; sharing only from the page |
| 14 | [Henkel 2014](https://digitalcommons.fairfield.edu/psychology-facultypubs/26) | a close look at a part is remembered better: `near` |
| 15 | [iNaturalist users 2025](https://reference-global.com/article/10.5334/cstp.823) | learning is the first motive |
| 16 | [Compton on oatmeal](https://www.vice.com/en/article/nz7d8q/no-mans-sky-review) | a new seed is not a new thing |
| 17 | [Short on generated text](https://emshort.blog/2016/09/21/bowls-of-oatmeal-and-text-generation/) | say only what the world really does |
| 18 | [Faulkner on Umurangi Generation](https://thebigidea.nz/stories/te-ao-maori-taking-gaming-by-storm) | never grade a photograph |
| 19 | [Starfield surveys](https://pcgamer.com/starfield-scan-survey) | several scans of one kind is the common complaint: one is enough |
| 20 | [New Pokémon Snap](https://www.trustedreviews.com/reviews/new-pokemon-snap) | one picture of a kind each trip wears thin: count them all |
| 21 | [Endless Ocean Luminous](https://digitaltrends.com/gaming/endless-ocean-luminous-review-nintendo-switch) | never open anything by a count |
| 22 | [Elite Dangerous exobiology](https://medium.com/outpost2/exobiology-and-grinding-in-elite-dangerous-odyssey-f4b00fbf3309) | nothing half done is ever lost |
| 23 | [Mass Effect 2, a defence](https://pcgamer.com/why-i-love-scanning-planets-in-mass-effect-2) | **dissent:** some love slow looking; let them |
| 24 | [Merlin's life list](https://www.allaboutbirds.org/news/?p=44731) | a page is a memory: keep when and where |

Where we went against advice: source 12's camp and our reader of sources would hide empty pages by default. The owner asked for a book that fills, so blank frames are the usual setting and "none" is one press away. Try both on people.
