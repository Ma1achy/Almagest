# Nested frames and the camera origin

Goal: fly from a planet to the edge of the visible universe in one seeded scene, with no jitter and nothing that shimmers when the coordinate origin moves.

Three rules carry the design.

1. On the CPU a position is a **frame plus a double-precision offset in it**. Positions are never flattened into one coordinate.
2. The GPU gets points **relative to a moving origin near the camera**, and nothing else.
3. Noise and cached pages are addressed by **frame and integer cell**, never by the moving origin.

Status: the first slice is in the tree (section 8). Star systems, planets and distant galaxies as scene content are not.

## 1. Where precision was lost

Line numbers are those of commit 59eb14f7. `kpcPerUnit` is 4.73 for the Milky Way and 4.00 for `tightly_wound`. "Error" is half a unit in the last place of an f32 on one axis at 8 kpc: 2.8e-4 pc (Milky Way) and 4.8e-4 pc (the other). It grows with distance from the galaxy's centre: about 1e-3 pc at 30 kpc, 0.03 pc at 1 Mpc, 30 pc at 1 Gpc. Pixels are for a 1000 px focal length; a longer lens multiplies them. The near plane sits at 0.6 to 0.9 pc today, so 1 pc is close range.

| Where | What is rounded | Error in pc at 8 kpc | Pixels at 1 pc | Pixels at 10 pc | Kind | Now |
|---|---|---|---|---|---|---|
| `dust-volume-march.wgsl:87, 157, 496, 815` | the eye, read from `obs.inv_cam_r*.w` (`renderer.ts`, `refOrig`) | 5e-4 | 0.5 | 0.05 | the whole volume jumps against the stars as the camera moves | fixed |
| `vt-sample.wgsl:690, 762, 827, 913` | every sample: `eye + dir t` as a galaxy coordinate | 5e-4 to 1e-3 | 0.5 to 1 | 0.05 to 0.1 | differs per pixel | fixed for noise and brick texels |
| `vt-sample.wgsl:672`, `dust-field.wgsl:188` | noise address `q * frequency`; finest octave has a period of 0.0105 pc | 0.03 to 0.05 of that octave's cell, 0.1 at 30 kpc | as above | as above | grain crawls | fixed |
| `vt-sample.wgsl:650`, `dust-field.wgsl:86` | backtrace angle of a few radians, times the radius | 5e-4 and more, plus the GPU's own `sin` error (up to 2e-4 absolute on the software GPU, or 1.5 pc) | device dependent | | swirls the grain | fixed near the camera |
| `dust-volume-march.wgsl:519, 854, 1512`, `dust-volume-common.wgsl` `local_position` | galaxy point less galaxy centre, for the stellar field | 5e-4 | 0.5 | 0.05 | smooth field, not visible | fixed as a side effect |
| `tree.ts:70`, `vt-traverse.wgsl` `vt_to_local` | a placed galaxy's translation | 5e-4 | 0.5 | 0.05 | constant offset | remains, smooth fields only |
| `vt-traverse.wgsl` `vt_contains`, `vt_locate`, `vt_exit` | node faces, `cell * edge` | 5e-4 | 0.5 | 0.05 | 1/800 of the finest voxel (level 10, about 0.4 pc) | remains; see section 5 |
| `tile-cull-count.wgsl:276` | star position less origin | origin residue is added back (`low_origin`) once depth < focal / 1e5 units, 40 pc here | 0 | 0 | none | was already right |
| `camera-starfield.ts:462` and every `RadiativeSplat3D.pos` | a star's own position, stored as f32 galaxy coordinates | 5e-4 | 0.5 | 0.05 | fixed offset per star, no jitter; closer than that a binary or a planet's star needs its own frame | remains |
| `prims.ts`, `vt_prims_march` | cloud and cluster centres | 5e-4 | 0.5 | 0.05 | sizes are parsecs, not visible | remains |
| `splat-types.wgsl` `camera_eye_world_3d` | eye for fluxes and the sky shell | 5e-4 | relative flux 1e-3 at 1 pc | 1e-4 | not visible | remains |
| `sky-layers.wgsl:248` | nearby galaxies less eye, kpc | under 0.06 at 1 Mpc | 0 (they are kpc or more away) | 0 | none | remains until they become frames |
| gas and star maps (`vt_gas_sample`, `star_local`) | hardware filtering has 8-bit weights | 1/256 texel, about 0.4 pc in azimuth at 8 kpc | a step in a smooth ramp of 1/256 of one texel's contrast | | inferred, not measured | remains |
| CPU: `cameraEye`, `flyPos`, `panGal` | f64 galaxy coordinates | 1e-12 (28 km) | 0 | 0 | too coarse beside a planet | nested frames |

`light-cone.ts` and `cluster-frame.ts` work in doubles from the eye and are fine.

## 2. Frames

`src/core/frames.ts`

| Frame | Unit | Offset resolution at its edge | Entered within |
|---|---|---|---|
| universe | pc, with integer cells of 1 Mpc | 1.2e-10 pc (3.6 million km) | everywhere |
| galaxy (the scene's unit) | `kpcPerUnit` kpc | 1e-12 pc (28 km) at 8 kpc | 40 units |
| star system | AU | 0.03 mm at 1 AU | set per system |
| body | km | under a micrometre at Earth's radius | set per body |

A `Frame` holds its unit, its origin (cell and offset) and rotation in its parent, its entry radius, and a link to its parent. A `FramePosition` is a frame, a cell (universe only) and an offset. Frames are plain data and are compared by id, so they survive `structuredClone`.

- `move` adds in the frame's own unit. `normalise` carries whole cells without rounding.
- `convert` goes through the deepest common frame only. Two points near one planet never touch a galaxy coordinate.
- `separationPc` subtracts cells first, then offsets.
- Up and back down costs the resolution of the frame passed through at that place and no more: 6e-5 m through a star system, 4e-12 pc through the galaxy, 4e-10 pc through the universe. The unit tests hold these limits.

Orientation stays on scene axes in this slice. `convertVector` turns directions when a rotating body frame needs its own.

## 3. Changing frame in flight

`settle` leaves a frame past 1.25 times its entry radius and enters the best-fitting child inside its radius. The gap stops a camera on the edge from flipping. The point does not move; only its description does.

`flyBy` adds each flight step in the camera's own frame. `CameraState.place` keeps that position; `flyPos` stays its image in the scene frame, so every reader and writer of `flyPos` works as before. If something else sets `flyPos`, the stored place no longer matches it and is dropped.

The live app flies through two frames today, the scene and the space around it. Speed is still set by `computeDistanceScaledSpeedMult`, whose floor is about 10 pc/s. Star systems need a floor that follows the current frame.

## 4. Origin moves

The origin is `cameraFrame(camera).origin`: the eye in flight, or the foot of the eye on the pivot plane for a distant telescope view. It is computed in doubles every frame, so it moves continuously and there is no re-basing event to hide.

Uploaded per frame (`VtHost.setOrigin`, `engine/volume/origin.ts`, `DustVolume.writeUniforms`):

- per system, the two transforms with the origin taken out of their translations, in a second buffer (`vt systems (view)`);
- per system, 65 rows of `vt_tables`: the origin's noise address per octave, once for the gas and once for the named clouds (which shear less), and its lattice cell;
- per galaxy, its centre less the origin, for the stellar field.

That is 1040 bytes of rows and 224 of transforms per system. The march's world points are then offsets from the origin. Its eye is zero (or, far out, a small per-ray offset), and no galaxy coordinate passes through f32.

## 5. Stable noise and cache keys

**Noise.** Octave k reads the lattice at `R_k q f_k + offset_k`, with q the galaxy point in the sheared flow frame, one for all octaves. Named clouds live for less time and are wound less, so the origin's addresses are kept twice (`dust_anchor_set`). The CPU evaluates that at the origin in doubles and splits it into an integer cell and a remainder. The shader adds `R_k dq f_k`, where dq is the sample's small offset in the same frame, and hashes `cell + floor(remainder + ...)`. The hash starts from a sum that is linear in the cell, modulo 2^32, so the whole cell is uploaded as that one word. It sits beside the remainder: one `vec4` per octave, and no limit on distance. The address is that of the galaxy point whatever the origin is. The seed and the pattern are unchanged.

The flow frame rotates with radius, so dq is not a plain difference. `dust_place` uses `R(a) w - o = rel + (R(a) - 1) w`, where `a` is the difference in backtrace angle, found from the difference in radius and from distances to the table's knots. Every term is as small as the offset.

**Bricks.** Pages stay keyed by system, level and integer cell. `vt_box_rel` gives a node's corner relative to the origin by cancelling integer cells at level 20 first. The page cache uses it once per span. Finding a node and its exit faces still uses the f32 position. At level 10 that is 1/800 of a voxel; past about level 12 those functions must take the relative form too. This is the first job of any deeper content.

**Fills.** Dust and light bricks are filled through the tree's own transforms, never the view's. Otherwise a brick lit while the origin was far away would keep that origin's rounding.

**Keys.** The deposit and scene keys do not contain the origin. The march's accumulation key contains the eye in doubles, as before.

**Bits.** These integers travel in float rows. Hash words are chosen, and octree cells biased, so that their bits are never a NaN, an infinity or a denormal. Octree cells saturate at 2^29, 800 units from the centre; past that the remainder carries the rest at f32 precision.

## 6. Cost in the hot loop

Counted from the source, per dense sample:

| Part | Change |
|---|---|
| position, stellar field, brick texel | none; the same operations on smaller numbers |
| flow frame, once per octave | not counted yet: each octave now has its own angle, so its own turn and half a `vec4` load |
| each band of four octaves | 1 more `vec4` load |
| each resolved octave | about 19 fewer float operations, 1 more integer one, 1 more `vec4` load |
| per span | `vt_box_rel`: 2 loads and about 20 operations |

A resolved octave costs some 150 operations, so arithmetic falls slightly with many octaves and rises slightly with few. The loads are the open question.

Timed on the software GPU, a whole `vt_sample_dense1` (maps, brick, noise) against 59eb14f7, medians of interleaved runs:

| Sample | Extra time |
|---|---|
| near the camera, all 16 octaves | 4 to 8% |
| 6 octaves | 4 to 15% |
| no octave resolved | 5% |

A CPU pays far more for a bounds-checked storage load than a GPU is expected to, and it does not show register pressure, so this says little about a real GPU. **Not measured on real hardware.** `ks_dense1` sits near a register limit on Apple M3 according to its own comments: run `npm run perf:gate` there before merging. If the loads do show, the anchor rows can move to a uniform buffer.

## 7. Several galaxies, and curved rays

**Several galaxies.** Each galaxy is one system of the one octree with its own transform and its own anchor rows. A galaxy's origin position is `convert(origin, its frame)`, so a galaxy in another universe cell costs nothing extra in precision. `placedFrame` already builds the merger scenes' galaxies this way. The limit is four systems (`VT_MAX_OVERLAP`, table sizes). Many galaxies need a pool of systems chosen by projected size, with the light cone as the tail.

**Curved rays.** Nothing assumes a straight ray from the eye:

- a sample is a point relative to the origin, however it was reached;
- `VtRay` carries its own origin and direction, so a bent ray is a chain of straight `VtRay` segments;
- noise, bricks and the stellar field take the point, not the ray parameter.

A segment's origin must be kept as an offset from the camera origin, and the footprint must come from the ray bundle rather than from distance. Precision at a far point is relative to its distance from the origin. This is finer than a pixel unless the lens magnifies by more than about 1e4 (estimated from f32, not measured); a second anchor near the lensed source would cover that. Lensing itself is still a pass over the background.

## 8. What the first slice contains

- `core/frames.ts`: frame types and conversions. `universe/scene-frames.ts`: the scene's frame.
- `camera.ts`: `flyBy`, `cameraPlace`, `CameraState.place`, used by `stepFlyCamera`.
- `makers/galaxy/physics/dust/anchor.ts`, `engine/volume/origin.ts`: the origin as cells and remainders.
- `dust-field.wgsl`, `vt-sample.wgsl`, `vt-traverse.wgsl`, `dust-volume-march.wgsl`: origin-relative points.
- Tests: `tests/unit/frames.test.ts`, `tests/unit/noise-origin.test.ts`, and `tests/noise-origin.spec.ts` on a GPU.

Measured on the software GPU (SwiftShader), 4096 points from 0.001 to 10 pc from the origin, largest error of a band's standardised noise sum:

| Origin | Origin-relative | Exact field at the f32 galaxy point | Same points from two origins |
|---|---|---|---|
| 8 kpc | 1.3e-4 | 4.1e-2 | 2.0e-4 |
| 30 kpc | 1.1e-4 | 2.0e-1 | 1.9e-4 |
| beside a table knot | 1.4e-3 | 4.8e-2 | 1.3e-3 |

The picture must not change where the old precision was good enough. Dust column and `raster` readbacks at 64 x 64, against 59eb14f7, on the same software GPU:

| View | Largest relative difference of a pixel (column, raster) |
|---|---|
| disc and merger, orbit about the centre (origin exactly zero) | 0, 0 |
| from the Sun, accurate `sin` in both builds | 1.1e-4, 2.1e-4 |
| inside a spiral's disc, accurate `sin` in both builds | 8.5e-5, 1.5e-5 |
| merger from an off-centre eye, accurate `sin` in both builds | 1.7e-6, 4.0e-6 |

With SwiftShader's own `sin` the view from the Sun differs by up to 12% in the column and 25% in the raster at single pixels (sums agree to 3e-5 and 1e-3). There the old noise sat about a parsec off, by the error of `sin` times the radius. The new noise barely uses `sin` near the camera.

## 9. Next

1. Give `vt_contains`, `vt_locate` and `vt_exit` origin-relative faces, then raise the content depth.
2. Star positions as cell and remainder, so that `low_origin` and `precise_axis` can go.
3. A star-system frame as the first nested content, with speed and near plane set per frame.
4. A pool of galaxy systems placed from the light cone.
