# Exact minds

From `cloud/exact-minds` (02b11afa1), whose own page said only "work in progress". This is written from its code.

A region of 32 deer in each of four herds, three boars, two hunters and a flock of 40, on ground of its own. Every moment, of any year, is asked for directly; it is the same to the last bit whether one jumps there, waits for it or comes back to it.

- **Lives** (`plan.rs`): each place in a herd is held by one life after another, drawn in windows of many years, so that births balance deaths and any year is read in the same few steps. Causes: hunted, winter, sickness, age.
- **Days** (`herd.rs`): twelve windows of two hours. A window names where the group will be; the way there goes round water and steep ground on a coarse map. Members have their own places, delays and mouthfuls; calves stand by their mothers until the next spring. Nights and noons are spent lying down.
- **Hunts** (`chase.rs`): planned in the book of the year: who, whom, when, and whether it is caught. How it goes is solved from its own start; four ways of ending it were tried.
- **Company** (`company.rs`, `block.rs`): neighbours keep apart and go together, worked out in blocks of 4 s with a run-up, so that no hidden past is needed.
- **Bodies** (`body.rs`): the walker of the one motion system on a given track; its stride's clock is pinned every 4 s.
- **Flock, leaves, gusts, seasons** (`flock.rs`, `leaves.rs`, `season.rs`): the same way of asking.

## In the engine

`src/fauna/minds` (Rust as wasm behind `minds.ts`): who is there and where, the body of each in its stride, the hunts of a year, the height of its ground. The motion core (`src/fauna/motion`) is now the state this work stands on: sines, roots and powers of its own (`det.rs`), so that native and wasm agree, and a walker that can be put on a track.

Not yet: nothing draws them. The bodies are the motion system's deer, whose skin is the parked red deer. The region's ground is its own; on a world's ground it needs that ground's heights in place of `ground.rs`.

Tests: `src/fauna/minds/core/tests`, `tests/unit/kinds/minds.test.ts`.
