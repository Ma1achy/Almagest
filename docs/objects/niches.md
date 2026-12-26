# Lands of cloud/niches in the engine

Places `n-pavement`, `n-rocks`, `n-pan`, `n-seep`, `n-gorge`, `n-sink`, `n-fog`, `n-dome`, `n-springs`, `n-cave`, `n-pasture`, `n-line`, `n-bog`, `n-tufa`, `n-boulders`, `n-drifts`, `n-flows`, `n-clouds`.

- **Old code, whole:** `src/makers/ground/niches` (Rust, as wasm) solves a land: heights, water, warmth, soil, and which of 228 kinds stands where. It stands on the files of `cloud/planet-climate` in `src/makers/ground/climate`. Changed: file reading and timing are out, one thread in a browser.
- **`src/makers/flora/sites/niche.ts`** puts it into the engine, step by step as the old `dress.ts`: nested maps for ground and water, trees and bushes by their old makers, small plants, fallen leaves within 14 m. `src/kinds/rock-roof` is the cave's roof.
- **Same numbers:** `tests/unit/kinds/niches.test.ts` holds the salt pan and the cave to files that the old program itself wrote.
- **Cost:** a land takes 15 to 25 s with four threads, some 60 to 90 s in one worker. Every worker that needs it works it out; the page gets it from a worker of its own (`src/makers/ground/slow.ts`).
- **Not there:** the six spots `v1-wood` to `v6-flush` of the generated planet's valley (their land is a solved file that is in no branch); the colour of hot water; small plants past 60 m, where the ground has their mean colour.
