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

**Dates a person reads.** *Universe:* billions of years since the start, and "3.2 million years ago". *Home:* the ordinary calendar near the present, plain years far from it. *Any world:* its own year number, day of the year and hour by its sun, read from its orbit and spin; year 1 begins at its northern spring. A world that never turns has a year but no day. The law is `src/universe/calendar.ts`.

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
| Walkers, flocks, chases | walkers 3 s, groups 8 s, a chase at most 60 s | Section 10 | Section 10 |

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

**May differ:** everything a graphics card computes for the picture only: noise detail, light, foam, blades of grass. So the card may never decide **whether** something exists or where the camera stands. Ground pages made on the card differ slightly from chip to chip: hence the saved height above ground, and the rule for feet in section 10.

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
| Motion (the same files on `animals-2`) | Plants, wind waves, loose things obey. `walk.rs`, `group.rs`: fixed steps and hashed chance, good; all members read the old step, good. But time is `tick x DT` in a double, the stride's clock is added up, and `enter` settles to under 1 cm, not to the same bits | Whole ticks from T; stride clock from the plan's distance; blocks |
| `alien-beasts` `mind.ts` | One running random stream, members moved one after another inside a step, a map of eaten food that never ends, whole afternoon run from its start | Chance by (address, step); read old, write new; food into the plan; blocks |
| Living places | Today's branch tip could not be read here; time not checked | Trees as class B slots; season from orbit and warmth |
| Disc | Patches live and die by their own clocks: good. A slice a frame ties the store to frames | A settled picture needs all slices at one T |
| Planet land | One finished age | Section 9 |
| Settlements, buildings | No branch on the remote yet. The brief asks for coarse, seeded, stored steps | A chronicle with dates |

## 7. The test for every kind

`same-moment(kind, T)`, at T near now, a billion years back, and a billion ahead:

1. **Wait:** 600 frames up to T. 2. **Jump** to T from a million years off. 3. **Backwards:** 600 frames down to T. 4. **Uneven:** random frame times and speeds, with a pause.
5. Fresh page, other worker count.
6. **The hunt:** a herd crosses a hunter's ground, with the chase in the middle. Reached by waiting, by a jump into the chase, and backwards; at 30 and at 120 frames a second; with the camera beside it, and with the camera away until the last second. Every animal's place, act and feet equal bit for bit.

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

## 10. Minds, paths and movement

**What makes it possible:** animals do not decide their fate, they act it out. The plan says what happens; the mind and the body show how.

| Layer | Class | Says | May read |
|---|---|---|---|
| **Plan** | B; C2 for families and feuds | Born, died and of what; home, today's route and tasks; whom it meets, when, and **how it ends** | Records, climate, coarse ground, other plans |
| **Reaction** | D | Offset from the plan (at most 4 m, larger bodies 3 lengths), turn, hurry, alarm | Plan; its own company's last step; fixed ground |
| **Pose** | D, short | Feet, trunk, tail, breath | Plan and reaction |

- **Learning sits in the plan.** "Was hunted here yesterday" is a question to the plan's past pieces, not a memory in the brain. A brain may hold a mood, which dies with its block.

**Company: the bound on who can matter.** Neighbours of neighbours would tie the whole plain together. So the plan puts every animal in one company of at most 64. **Reactions cross only inside a company.** Of all others an animal sees the plan, never the reaction. A meeting that matters (a hunt, two herds mixing) is an **encounter**: a planned piece, at most 60 s, that makes one company of all who take part. If any member is near the camera, all are computed; nobody beyond is.

**Blocks: the bound on the past.** Time is cut into blocks of 8 s on the grid of T.

- A block starts 8 s early, with everyone at their plan. A steady pull back to the plan, about 1 s long, makes the start wear off: 4 m either way leaves some 3 mm (DERIVED for one animal alone; neighbours change it, **so measure it**). The last second of a block is blended with the next. Both are exact, so the blend is too.
- An encounter is one block from its own start. Nothing is joined in the middle.
- A walker's block is 4 s, with 3 s before it. The stride's clock comes from the distance along the plan plus the offset along it, a value and not a sum, so both blocks have the same feet down. A foot changes block in the air.
- **All together:** what an animal does now depends on at most the last 23 s of at most 64 animals (7 for the body, 16 for the reaction before that), or on one chase from its start. Nothing reaches further, except through the plan.

**Order.** All read step n and write step n + 1. Members go by address, never by distance, loading or worker. Steps: groups 1/30 s, bodies 1/120 s. The frame rate only picks where between two steps to read.

**Brains.** A small net fits: 32 inputs, two layers of 16, 8 outputs, 896 products; weights of 8 bits, sums of 32, clamps for curves. Inputs are rounded to whole steps first. It gives wishes (aside, faster, head up), not deeds. Chance is `hash(address, step, use)`, never a running stream.

**Cost of 100 near animals** (motion job's times on one cloud core, scaled; not timed here)

| | |
|---|---|
| Nets at 10 decisions a second | 15,000 products a frame: next to nothing |
| Bodies | 84 ms a second, 1.4 ms a frame at 60; joints another 2.2 ms |
| A jump: bodies, 7 s at worst | about 6 ms each, 0.6 s in all, spread over workers |
| A jump into the end of a chase of 64 | 1,800 steps, about 0.35 s |

Until that is done the bodies walk their plan in the form without memory (`plain`). That counts as loading.

**Paths.** Routes are part of the plan.

- Costs are whole numbers on coarse maps made by the processor at two fixed sizes (about 1 km and 30 m), never read from the card's pages.
- Ties go to the lower cell number. The budget is counted in **nodes** (20,000), never in time. If it runs out, the answer is the best cell reached, and the plan makes do with it.
- **Ground not loaded** changes nothing: a route asks for its own maps and waits. Until then the animal is not shown. It is never shown elsewhere.
- Stones and trees in the way come from their `place` rules at a fixed size, not from what is on screen.

**Feet.** What decides a step (slope, roughness) is read from the processor's ground at one fixed size. The foot is then set on the drawn ground by a small lift of the leg, for the picture only.

**Level of detail** changes only what is computed, never what happens. Far: the plan. Middle: plan and reaction. Near: all three. Reaction may be left out only while its largest offset is under the picture's allowed error, so nothing jumps.

**The visitor.** I accept your rule, with a change: a bubble instead of a chase.

- The world never notices the camera. With "animals notice you" on, each animal is moved aside from where its plan has it by a formula of its distance to you, and lifts its head. As you leave, the formula brings it back: no memory to fade.
- It sees you only as a **trace**: your place every 2 s, rounded to half a metre, the last 16. A saved picture carries these 96 bytes when the setting is on, and the same trace gives the same animals.
- Your bubble cannot push prey into a hunter, or change any plan.

**Loose bodies.** Falling, blowing and floating things are formulas. True contacts (a rockfall, a felled tree) are events: at most 20 s of fixed steps from their own start, in a fixed order of pairs, and the resting places are given by the plan or by the chronicle. Nothing is pushed for ever.

**One machine code.** Plan, reaction and pose run only in the Rust core, as WASM on the web, with its own sine and root and without relaxed vector instructions. Then doubles are safe everywhere (from memory; the hunt test proves it). JavaScript versions are for drawing only.

**What is lost**

- Hunts have no true outcome: the plan has already chosen it, and the chase is steered to meet it. A clever net can make a chase look better, not save the prey.
- Nothing you do lasts, unless it is written as an edit with a date.
- No surprises that grow from small causes: no stampede that spreads over a plain, no herd that finds its own new route, no creature that learns.
- Two groups pass through each other's reactions unless their meeting was planned.
- After a jump there may be a moment of plainer movement.

**Weakest points:** how fast a real group forgets its start, and making a chase meet a fixed end without looking led. Both can be tried today with `group.rs` alone.

## 11. Lasting, small and solid

**Lasting.** Nothing is spawned because you came, vanishes because you left, or catches up when you return: the plan is read at the present time.

- **The same individual** is its address: place, kind, slot, number of its birth window. After an hour it is further along its plan. After ten years the plan says it is older, or how and when it died and who holds its place now. A bookmark on it answers either way.
- **Arrivals** have a cause in the plan: born at a mother or in a nest, hatched, or walked in along a route that starts beyond the horizon. Late loading shows the coarser form first, never an empty place that fills.
- **Your changes** are dated edits: moved, felled, built, named. Proposed bounds: 10,000 and 1 MB a universe, 256 in one 30 m cell. At a bound the next one is refused with a message; none is dropped. An edit alters routes only if it changes the 30 m map.

**Small things.** Whole-number arithmetic is exact on graphics cards too, so the card may read an event by the same hash. It may never decide one with fractions.

| | Fixed, in whole numbers | Free on the card |
|---|---|---|
| Leaf falling | Its address; the tick it lets go (day from season and kind, moment from that hour's gusts); tick and place of landing; tick it has rotted | Its tumbling between the two |
| Leaf rustling | Seed, phase and beat; the wind pieces that shake it | Bend and flutter |
| Rain, snow | Shower pieces; each drop's cell, number and start | Streak, splash |
| Lightning, gust | Piece, start, path seed | Glow, wave over the grass |
| Wind waves, foam | Seed and whole phase of each wave; grid of the steps | Height, lace |
| Ring on water | The drop or foot that made it, and its tick | Ripple |

**Leaves add up:** on the tree + in the air + on the ground + rotted = grown. Each leaf is in exactly one, by comparing T with its three ticks. From afar the shares come from the same ticks' distribution, so bare twigs and covered ground agree. Test: count one tree at ten dates.

**Solid.**

- Collision runs in the Rust core on the processor's own ground at one fixed size, and on simple solids from the `place` rules. You are a ball or a capsule, moved in steps of 1/120 s in the body's turning frame.
- Each step is **swept**: the whole way is tested, first against planets and moons as balls, then against the ground. So no speed carries you through. Work is limited by a count; if it runs out, you stop short.
- If the drawn ground is a little higher, only the eye is lifted. Seas, clouds and the depths of giants are not solid.
- **Your movement is input, not world.** It has an endless past, so it cannot be worked out from T.

**A saved journey holds:** world version, seed, edits, starting moment and pose, settings that steer, then your inputs by step number, rounded, written only when they change, and a full mark of your state every 10 s. A jump into it starts at the last mark. At worst about 6 bytes for 60 changes a second, some 1.3 MB an hour (ESTIMATE). A planned flight needs only its journey record.
