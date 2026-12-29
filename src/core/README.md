# core

What everything else counts on, without a graphics device.

- `frames.ts`: nested frames, universe > galaxy > star system > body ([`docs/nested-frames.md`](../../docs/nested-frames.md)).
- `camera.ts`, `camera-state.ts`, `optical-zoom.ts`: the camera's pose, flight, collision with ground, focal length.
- `rng.ts`, `noise.ts`, `streams.ts`, and their WGSL twins: seeded random numbers. A stream number belongs to one use for good.
