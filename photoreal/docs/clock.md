# One clock for the universe

24 December 2026. A design; nothing was run. DERIVED = worked out here. **The law: everything seen is a function of (world version, seed, edits, time). Nothing may depend on how that time was reached.**

## 1. The clock

**T is one whole number, 96 bits with sign, in steps of 2^-32 second** (0.23 nanosecond): 64 bits of whole seconds and 32 of parts. It reaches 292 billion years each way (DERIVED).

- **Zero is the present at home;** I propose 1 January 2026, 00:00 UTC. The start lies 13.787 billion years before, one constant from the cosmology table.
- **The present tick is not enough alone:** 1/16 s in 64 bits reaches 18 billion years. It stays as the unit for orbits: tick = seconds x 16 + the top 4 bits of the part. The lower 28 bits are the part of a tick. A body that turns more than once a tick (a pulsar) must also keep its whole turns a tick, for that part.
- **Never seconds in a double.** At the universe's age a double steps by 64 seconds. All code gets one of two calls: `phase(T, rate)` for things that repeat, `window(T, length, offset) -> (number, share)` for things that live and die. Both work in whole numbers and hand back a small double.
- **Films and fast time** compute T from the frame's number, never by adding steps.

**What "now" means far away**

| Where | Time shown | Why |
|---|---|---|
| Inside one star system | T | The delay is minutes to hours and nobody sees it. Exact is a setting |
| Inside the galaxy you are in | T | Otherwise every star would jump as you fly |
| Another galaxy | T less the light's way to its edge, one time for the whole galaxy | At 20 million light years it is seen 20 million years younger. The delay shrinks to 0 as you arrive, so it ages before you and nothing jumps |
| Beyond | As the universe plan 4: delay from the camera, from home, or none | Flight back to the first light needs the stopped clock |
| A black hole's disc | Its own time at each point | Its pattern changes faster than light crosses it (`DISC-PORT.md`) |

A thing is asked for as `state(address, T, mode)`. Only `clock.ts` turns that into its own time.

**Fast journeys.** T is the outside clock. The **aboard clock** is a second number, used only for display and for the crew's day. A journey is a record: from, to, starting T, law. Place and both clocks are closed forms of it.

- *Burn all the way, then brake:* at 1 g to a star 4.37 light years off, 6.0 years pass outside and 3.6 aboard. Across 26,000 light years it is 26,002 and 19.8 (DERIVED). T really moves on, so you arrive in a later world.
- *Warp:* T moves on only by the aboard time.
- The relativistic view is a view setting: off, in journeys only, or always.

**A saved picture stores:** world version, seed, edits (or their hash), T, clock mode and its origin, the place as address and offset in its own frame, height above ground, direction, lens, exposure as set, look and bands, aboard clock. About 120 bytes without edits (ESTIMATE).

**Dates a person reads.** *Universe:* billions of years since the start, and "3.2 million years ago". *Home:* the ordinary calendar near the present, plain years far from it. *Any world:* its own year number, day of the year and hour by its sun, read from its orbit and spin; year 1 begins at its northern spring. A world that never turns has a year but no day.

## 2. The law by class

| Class | Things | Method |
|---|---|---|
| **A. Formula** | Orbits, spin, tides, seasons, eclipses, waves from a spectrum, sway, ripples, meteor paths, falling loose things | Direct. Phase in whole numbers |
| **B. Pieces in windows** | Lows and fronts, gusts, showers, clouds, lightning, flares, eruptions, meteors, single trees and animals, a herd's day | Time is cut into numbered windows per slot. (address, slot, window number) seeds a piece with birth, life and strength 0 at both ends. Ask the present window and those before it that can still reach here. Lives that differ widely go on a ladder of window lengths |
| **C. State from age** | Galaxies, stars, nebulae, planets | Records at fixed dates, light read between them |
| **C2. A chronicle** | Mergers, settlements, ruins, landslides, floating islands, eruptions on record | Made **once** by a worker as a list of dated events, then read at any T. Making it may step through history: its cost does not depend on T and nobody waits it out |
| **D. Short memory** | See below | Rebuilt from a limited past |

**Memory, honestly.** A thing with memory gets a length M after which the past has **no** effect: weights fall to exactly 0, they do not merely fade. Its steps lie on a fixed grid of T, not on frames. Waiting then keeps a cache; a jump rebuilds the same sum.

| Thing | M | How | Cost of a jump |
|---|---|---|---|
| Foam | 11 s | As `ocean-2` does: the largest fold in the last seconds | One window of wave reads |
| Water rings, splashes | 10 to 60 s | Each drop is a class B piece | none |
| Smoke, spray, leaves in the air | life of a puff | Each has a birth and a formula; no fluid solver | none |
| Disc's gas | 2 patch lives | All slices at one moment | one full fill, instead of a slice a frame |
| Wet ground, puddles | about 10 days | Rain of past systems, less drying; hourly, on a coarse map | some 240 reads a cell (DERIVED) |
| Snow, fallen leaves, floods | 1 year of the world | Daily sum since the last bare season | some 365 reads a cell (DERIVED) |
| Tracks | to the last rain or wind | Passes of the herd's path (B) since then | the list of passes |
| Walkers, flocks | 2 strides; groups: to be measured | Blocks on the grid of T, each with a run-up from a plain start. A foot changes block only while it is in the air | about 300 steps of 1/120 s a near animal (ESTIMATE) |

**Refused:** any state whose past has no end, such as a fluid run or a crowd that learns. **Edits** hold for all time unless given dates "from" and "to".

## 3. Not part of the world

Exposure gliding, picture history, noise samples, loading, the hand on the camera. Allowed to differ on the way, not at the end. **A held picture must not remember how it came about:**

1. When the camera and T stop, history is dropped as soon as a fresh sum can replace it. That sum starts at sample 0 of a fixed sequence, with a fixed number of samples.
2. Exposure's resting value is worked out from the picture alone, never from the last exposure.
3. "Settled" is said only when all pages, records and levels asked for are in, at the levels the rule wants, not whatever happened to be loaded.
4. A saved picture is always the settled one.

Two settled pictures of one moment on one machine then match, apart from the last bits a graphics card may differ by from run to run.

## 4. Pace

One rule: compare the world time of one frame, D, with the thing's own period or life L.

| D against L | Shown |
|---|---|
| under 1/8 | As it is |
| 1/8 to 1/2 | Drawn over the frame's whole stretch, as an open shutter would |
| over 1/2 | Its mean: day and night as mean light, gusts as mean lean, lightning as a rate of glow. Single animals and drops leave; density stays |

Every kind of classes A and B must therefore give its **mean** as well as its value. Change from piece to mean is blended by D, never by a timer. Stopped is D = 0. Backwards is the same function; only motion blur turns round. While scrubbing, memory (D) shows its mean or its cached window and is rebuilt within a frame or two of rest.

| Wish | How |
|---|---|
| **A year in ten seconds** | A frame is 14.6 hours (DERIVED), so days would flicker. **Hold the hour:** each frame shows the same local hour of a later day. Every frame is a real moment. Weather goes to its mean; snow, leaves, rivers and light move |
| **A galaxy turning** | A turn a minute is 64,000 years a frame (DERIVED, 230 million years a turn). Arms move, clusters are born and fade; supernovae become a mean glow |
| **A star's life** | Even speed shows nothing for 90 % of it. Pace by change: speed is set so that brightness and size move evenly |
| **Mountains wearing down** | Hold hour **and** season; plants and snow as shares; land from section 6 |

## 5. Same on every machine

| Must be equal bit for bit | How |
|---|---|
| T, windows, phases, seeds, addresses, what exists, dates of events | Whole numbers |
| Records, places of bodies, paths of animals, search results | Doubles with + - * / and root, and **our own** exp, log, sin (`universe/det.ts`). `Math.sin` and its kin may differ by browser |
| Order | Results may not depend on which worker finishes first |

**May differ:** everything a graphics card computes for the picture only: noise detail, light, foam, blades of grass. So the card may never decide **whether** something exists or where the camera stands. Ground pages made on the card differ slightly from chip to chip: hence the saved height above ground.

**World version** is one number, raised when any rule changes what exists. A picture from another version still opens, with a plain note that the place may have changed. Old rules are not kept.

## 6. Audit

Foundation at 292c51b5c; branches at their heads today. Read, not run.

| What | Now | Smallest mend |
|---|---|---|
| `dust-volume.ts:958` | Streaming speed from `performance.now()`: decides what is loaded | The frame hands in time and speed. Harmless to the world once 3.3 holds |
| `volume/host.ts:494` | **Second leak:** the hand-over of summed nebula regions runs on the wall clock | Same frame clock; at rest go straight to the end |
| `renderer-session.ts` `advance` | Merger time adds up frame times and rounds to 3 digits: depends on the path | `mTime` from T |
| `body/scene.ts:60` | Spin from `timeS`, a double | `phase(T, rate)` |
| `stellarTimeMyr` | A setting for each galaxy | From T and the galaxy's record |
| Records in `physics/`, `subsystems/` | `Math.sin`, `exp`, `pow` in 65 of 78 files | `det.ts` where a record or a count depends on it |
| Universe catalogue | **Obeys:** knots, own exp and log. Conformal time in a double is too coarse for near things | Use it for galaxies only |
| Orbits (plan) | **Obeys** | The added whole turns of section 1 |
| `planet-wind` | **Nearly obeys:** no history, systems in numbered slots | Time is a double of seconds and the slot number is hashed as one word: use `window`, two words, `det` |
| `ocean-2` foam, river ripples | **Obey** by design | Foam's steps on the grid of T; `window` for ripples |
| Clouds | Heaps live in windows: good. **But the weather comes from a simulation of 28 days,** and the fine page follows air back 36 hours through it | The hard one: section 9 |
| `planet-weather-2` | Wind obeys; rain amounts and "minutes since" are set by hand in shots | Read them from systems of class B and a 10-day sum |
| Motion, earth animals | Plants, wind waves, loose things and the older gait and flock formulas obey. The new walkers, birds and groups keep state; `enter(mark)` settles to under 1 cm, not to the same bits | Blocks with a run-up |
| Living places | Today's branch tip could not be read here; time not checked | Trees as class B slots; season from orbit and warmth |
| Disc | Patches live and die by their own clocks: good. A slice a frame ties the store to frames | A settled picture needs all slices at one T |
| Planet land | One finished age | Section 9 |
| Settlements, buildings | No branch on the remote yet. The brief asks for coarse, seeded, stored steps | A chronicle with dates |

## 7. The test for every kind

`same-moment(kind, T)`, at T near now, a billion years back, and a billion ahead:

1. **Wait:** 600 frames up to T. 2. **Jump** to T from a million years off. 3. **Backwards:** 600 frames down to T. 4. **Uneven:** random frame times and speeds, with a pause.
5. Fresh page, other worker count.

- Records and list of what exists: **equal bit for bit** in all five.
- Settled picture: equal on one machine to within its own run-to-run difference; other machines within the kind's stated error.
- In between: no piece starts or ends above 1 % of its strength.
- A tripwire: `performance.now`, `Date` and `Math.random` fail the build inside `src/kinds` and `src/universe`. (`Math.random` in `surprise.ts` is fine: it picks a seed, which is saved.)

## 8. How a person uses it

- **Go to a date:** universe, home or this world's calendar; a slider from hours to billions of years; stop, play, backwards, speed; "hold the hour".
- **Go to the next... here:** each jump lands a little before the event, plays, and offers "back".

| Event | Search |
|---|---|
| Sunrise, tide, season, full moon, conjunction | Closed form, then a few root steps |
| Eclipse | Conjunctions one after another, each tested against the shadow |
| Storm, meteor shower, flare, eruption | Window numbers forward, only pieces that can reach here |
| Flood, first snow, flowering | Season first, then day by day in the sum of 2.D |
| Supernova, merger, ruin, founding | The dated list |

- A search has a limit and says so: "none in the next 1,000 years here".
- **Back** is a list of moments, place and T together. Saved pictures are entries in it.
- A place may not exist yet, or any more. Then the nearest thing that does is shown, with the reason.

## 9. The three hardest

1. **Weather that can be asked for any day.** Seeded systems (`planet-wind`) become the truth; the simulation only sets their habits (paths, seasons, rain). Clouds follow air back through that wind, which is a formula. The fine page costs about 140 processor seconds today (`planet-clouds.md`), so a jump shows broad cloud first, until it runs on the card.
2. **Land that changes over millions of years.** A globe takes some 12 to 40 seconds to make. So: land at a few dated chapters, made when asked; inside a chapter rivers stay put, heights wear by a law, coasts follow sea level. Joining chapters whose rivers differ is **unsolved**; at first it is allowed only from far away.
3. **Animals that react.** Anything answering its neighbours has memory. Blocks with a run-up give the same bits, but cost a burst of steps after each jump, and two blocks must meet without a visible twitch.
