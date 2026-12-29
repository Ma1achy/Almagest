# port-names: names, search, and places in links and pictures

Reference: none, it draws nothing; missing: a place that is found again beside the picture that was kept of it.

24 December 2026, from `unify-pub` 5eaccb66e. Sources: `cloud/names-and-search`, `cloud/share-links`, `cloud/picture-codes`. MEASURED: by the test or script named, on a busy M3 Pro. 

## Addresses

No second scheme (`src/names/where.ts`). A galaxy is the catalogue's address or a built-in scene with its seed. A star is a point of the star field: the seed its system is made from, its place, light, age and metals (`ofStar` in `session/star-system.ts`). A body is its id in the system's record.

The names study had a made-up list of what is inside galaxies. It is left out, and with it names for nebulae, clusters and landmarks: the engine has no address for them.

## Names (`src/names/name.ts`)

| Thing | Name | Way back |
|---|---|---|
| Region of 256 Mpc | one word, unique | from anywhere |
| Galaxy of the catalogue | a word, unique in its region: `Loronot, Kepea` | from anywhere; makes one tile of haloes at most |
| Smallest galaxies (level 12) | number only | by number |
| Star | a word from its seed, borne by many | among the stars at hand |
| Planets, moons, small worlds, comets | words that are kin, or for a third of stars plain words for what each is | through their star |
| Real galaxies the engine shows | their real names | by name |

**Numbers** (`number.ts`): `UnG ...` is a galaxy's address and turns back into it with no list. `UnS ...` is a galaxy, a star's seed and a body; the star is found only among those at hand. The last sign catches every single wrong sign and every swap of neighbours (tested). Things in built-in scenes have no number.

## Search (`src/search/`)

`SearchClient` over `worker.ts`: `move(look)`, `scenes(list)`, `ask(text)`, `about(where)`. Kinds of galaxy, star, planet, moon, small world and comet; nearest, biggest, hottest and so on; warmer, heavier, bigger than; with rings, a number of suns or moons; within a distance. English only.

- Galaxies come from the catalogue in shells outwards; out to 4 Mpc from haloes of 10^10 Suns, farther only larger ones, to 64 Mpc at most. Orders other than nearest look within 16 Mpc.
- Worlds: systems are made one star at a time, from the nearest, 2000 at most (MEASURED: 1.3 ms each). **Only stars the page hands over are known**; nothing else in the engine lists a galaxy's stars.
- It ends at 100 results or 10 s, rests every 8 ms, and says in a note what it looked at.
- Tests compare its answers with a look into every star.

## The record of a place (`src/names/place.ts`)

ONE record for album, link and picture, agreed with the interface lane. `fromSaved` and `toSaved` stand between it and `SavedView`.

| Size | Holds | For |
|---|---|---|
| whole | the kept view exactly, with every setting | album, text chunk of a PNG |
| core, about 140 bytes | galaxy and seed, star system, place, direction, lens, clock, orbit or flight | short link (under 200 signs after `#at=`), hidden mark |

Never in it: a path, a name, the date or clock of a device. What is read counts as a stranger's: length, ranges, checks. `missing` lists what could not be brought along: settings, edits to a galaxy, the lens (first layer alone), another version of the world. A place that cannot be told so shortly is refused when written, not cut.

The page must give the id of the open scene: a saved state does not hold it.

## Pictures (`src/names/picture/`)

Three carriers: text chunk, transparency (254 of 255), colours. MEASURED with `tools/names/harm.py`, 12 pictures (3 of the engine, 9 of studies), transparency and text lost, so colours alone:

| Done to it | Place found |
|---|---|
| Half or a third of the size; half or 70 % cut off; turned by 90 or 5 degrees; mirrored; 25 % brighter; blurred by a pixel; screenshot with a frame | 12 of 12 each |
| JPEG 90; long side 2048 and JPEG 80 | 12 of 12 |
| JPEG 75; long side 1600 and JPEG 75 | 11 of 12 |
| JPEG 50 | 7 of 12 |
| Long side 1080 and JPEG 70 | 6 of 12 |
| WebP 75 | 5 of 12 |
| Half cut off, half size, JPEG 75 | 1 of 12 |

No wrong place in 228 reads, and none in the 12 pictures never marked. So it holds for files that are cut, scaled or lightly packed, **not reliably for social networks and messengers: there the link must do it.** Real services were not tried, nor photographs of a screen.

**Not quite invisible.** The colours change by 1.4 to 4.1 levels (rms), up to 65 in single pixels. At twice the size it can be seen as fine grain in smooth dark parts and in small pictures. I would mark only what is shared, not the album's own copy.

Marking or reading takes up to a second or so; looking through a picture without a mark takes 4 to 7 s. Use `picture/worker.ts`.

The layout of the mark is frozen by a test: a change makes every marked picture unreadable.

The bytes of the place record are frozen by a test too, as written by 76ad8c710: albums and links hold them. `about`, the ball a view turns about, is handed back by `toSaved`; `restore()` passes over an id that the system does not have.

## Codes that can be seen (`src/names/print/`)

From `cloud/share-links`: the QR writer and reader, the strip of dots, the letters and the search for targets are the files of that branch. The strip was made for its short code; here it holds the first layer of the place record (60 or 84 bytes), so it is 102 or 130 columns wide in place of 62 or 78. The QR code holds the short link. Read after the hidden mark, by `picture/index.ts`.

On the page, under Share: `Code on it` (Off, Hidden, Dots, QR) and `Short link`. A saved picture keeps its own pixels unless a code is asked for. A copied one has the hidden mark, because a clipboard drops the file's text. A link `#at=...` opens the place.

## Hooks

None in shared files. For the interface: the search's `Look` needs the stars at hand (`renderer.heldStars()`, turned by `starAt` and `ofStar` as a click is now), and the place in the universe (`Universe`).

## Missing

1. From `cloud/share-links`: the code to be read aloud (an object and a rounded view of it), and its table of what each messenger does to a picture.
2. A place in a galaxy of the catalogue is written and read, but arriving there from a link was not tried in a session.
3. No list of the user's own names, marks and visits (`book.ts` of the study).
4. Whether a name exists is worked out with the catalogue of this version; a change to halo masses renames galaxies, numbers stay.
