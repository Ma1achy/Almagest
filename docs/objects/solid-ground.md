# Solid ground

On foot, what is drawn is what stops and bears a body: the ground of the finest pages there are, stones, trunks, walls, floors and stairs. From cloud/solid-ground, whose rules of a body and a visitor are taken over as they were.

## Parts (`src/engine/solid`)

| File | What |
|---|---|
| `shapes.ts`, `ground.ts`, `space.ts`, `visitor.ts`, `vec.ts` | The old rules: a body is swept, never sampled, so no speed goes through; feet hold on slopes by friction; steps up to 0.38 m; legs, falls, jumps, swimming; 120 steps a second |
| `bodies.ts` | New: triangles and round cones of a thing, sorted into boxes; and `Solid`, what a kind says of itself |
| `near.ts` | New: things within 28 m, their bodies made by the workers with the kind's own maker |
| `feet.ts` | New: the visitor on the ground of `kinds/planet/land/held.ts`, in cells of half a metre |

A kind says `solid` in its record (`engine/kind.ts`): which triangles, how a piece lies. Leaves, grass, cloud and animals say nothing and give way.

## What differs from the old branch

- Its ground was one maker's heights in cells of 1 m. Here it is whatever ground is drawn; when a finer page comes, the feet are put on that one.
- Its trees and boulders were cones and eggs of a test world. Here they are the skeletons and stones of the picture.
- Eyes are 1.7 m high, as everywhere in the engine (1.65 there). A run is 4.2 m/s on Earth, as there; the engine had 6 on every world. Pace goes with the pull of the world.
- On a sea one swims, the eyes 0.1 m over the crests of the waves that the wind raises there (lower where it is shallow). Before, one stood on it. A flight that ends over the sea sinks to that height in 1.8 s.
- A flight that ends inside a wall or a rock puts the visitor at the nearest free place; so does a thing whose form comes later. Inside: a line up and one to each side go through its skin an odd number of times.
- Up on foot is jump, down is crouch (and dive).
- Not taken over: `way.ts`, long flights round balls (the engine's journeys have their own), and `controls.ts` but as a driver of the tests: the engine has its hands.

## Not there yet

- Things that move (`Place.way`) do not carry or push, though `space.ts` can.
- The trunks of the crag places' conifers: one mesh with their needles.
- Flying goes by the engine's own height over the ground, and through things.
- Lakes and rivers of single places are walked through on their beds.
- Hanging rock is off by up to 0.12 m in columns 16 m wide, broken stones of the old makers by a twentieth of their width: coarser bodies than the finest drawn, which take seconds each.

## Checks

`tests/unit/solid`: the old branch's own tests (random ways on four worlds from a metre to a light year, none through), and `feet.test.ts` for the new parts.
