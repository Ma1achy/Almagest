# core

What everything else counts on, without a graphics device.

- `frames.ts`: nested frames, universe > galaxy > star system > body ([`docs/nested-frames.md`](../../docs/nested-frames.md)).
- `camera.ts`, `camera-state.ts`, `optical-zoom.ts`: the camera's pose, flight, collision with ground, focal length.
- `rng.ts`, `noise.ts`, `streams.ts`, and their WGSL twins: seeded random numbers. A stream number belongs to one use for good.
- `stream.ts`, `stream.wgsl`, `stream.rs`: a seed for each use of a seed, `stream(seed, 'part.use', index)`, the same bits in all three. Never `seed + 7`: the next seed has those draws too, one step on. New code uses it; `tools/streams/check.mjs` builds and compares all three.
- `stirs.ts`: every older way of stirring whole numbers into chance, by name, for the makers tuned on it. `lattice.ts`: the noise of land and plants. `black-body.ts`: the law of heat in each unit asked for.
- `shared/`: the same for the makers in Rust, one crate taken by path.
