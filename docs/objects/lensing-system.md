# One lensing system: how every mass bends every light (23 Dec 2026)

Extends `lensing.md` (galaxies and clusters, cited as LE), `black-holes.md` (BH) and `dark-matter.md` (DM). Reference code: `tools/objects/lensing-system/`. Pictures: branch `cloud/lensing-system-images`.

**Labels.** READ full text · ABSTRACT · SECONDHAND = search extract or another note · DERIVED = worked out or measured by the reference code · PRIOR = memory, check before it becomes a test. **arxiv.org is outside this machine's network, so nothing new here is READ.** Costs are operation counts (one add or multiply = 1). A time is given only as counts at an *assumed* 1 trillion useful operations a second. An M3 with 10 GPU cores peaks at about 3.5 trillion (SECONDHAND [1]). **Nothing was run on a GPU.**

m = GM/c². One pixel = 3.8×10⁻⁴ rad (60° across 3024) unless stated.

## 1. Main findings

1. **One path serves everything.** A ray is a short list of straight legs with one bend each, plus one integrated piece near a hole. Point masses, galaxies, dark haloes, clusters and holes all enter the same list, and every pass reads the same path.
2. **The weak bend is exact in position as well as angle** when placed at a simple spot: *as far ahead of the camera as the hole is now* (section 3.2). This also covers a camera beside or past the lens.
3. **The change from integrated to simple bending is under 0.1 pixel** over all camera distances from 20 to 10⁹ m, and at the change itself (DERIVED, tested). No fade is needed.
4. **One mass formula gives rotation curve, dark matter view and bending**: a sum of about 12 simple terms. It also gives, in closed form, the part of a halo's bend still ahead of a camera inside it.
5. **A ray round a spinning hole takes 4 to 6 large steps** with a tenth-order step, and gas can be sampled anywhere between them at no extra tracing cost. It holds in 32-bit.
6. **Only 2 to 8% of rays need tracing.** The rest are filled in from a grid of every eighth pixel, with a checked error (worst 0.3 of a pixel's footprint).
7. **The stored sky works.** Near a hole it adds no error of its own: 1.1% brightness difference with the hole and 1.1% without. Storing distance as well makes one map good for a 30 pc move instead of about 3.
8. **Ordinary galaxies show no bending in a wide view.** That is correct (section 9). The renderer today bends the deep field behind *every* galaxy with a hidden fixed lens, even with lensing off. It should go.

## 2. What the renderer does today (checked)

All of it is private to the background sky. Gas, dust, stars and the galaxy itself are never bent.

| Where | What | Fate |
|---|---|---|
| `src/engine/light/sky/lens-model.wgsl:9-93` | elliptical lens in screen pixels, companion, seven fixed sub-lenses | delete |
| `lens-model.wgsl:96-106` | critical-line overlay | keep the idea; draw from the path's stretch matrix |
| `engine/light/sky/lensed-sources.wgsl:12-155` | private source galaxies, four lens modes, bends scaled by made-up factors (0.86, 1.02, 1.14) | delete; sources become ordinary galaxies |
| `lensed-sources.wgsl:157-181` | private cluster members | delete; members become ordinary galaxies |
| `engine/light/sky/sky-layers.wgsl:485-500` | bend applied to the sky lookup. **Lines 493-500 bend the deep field by up to 0.5″ when lensing is off** | replace by the path's direction |
| `field-tiles.wgsl:7-13, 23` | the same hidden lens again, for the tiled deep field | delete |
| `sky-and-lensing.wgsl:84-98, 178-183` | calls to the above | replace |
| `engine/light/sky/bindings.wgsl:5-14`, `splat-types.wgsl:100` | lens uniforms | delete |
| `src/engine/light/lens/lensing.ts:87-107, 128-257` | Einstein radius as a slider in pixels, distance ratio clamped to 0.05–0.98 | delete the lens part, keep the sky part |
| `src/ui/schema.ts:504-525` | sliders | replace by the exaggeration factor (section 9) |
| `src/photometric/lens/{fields,mass,planes,compact}.ts` | tested physical lens maths, now under the one face `engine/light/lens/bend.ts`; the renderer uses it for the hole only | **keep as the CPU truth**; add the terms of 3.1 |

The lens presets in `engine/config.ts` must become real scenes: a lens galaxy at its distance and a source galaxy behind it.

## 3. Design

### 3.1 Lens record

One 96-byte record for each source of gravity, on the CPU in double precision and on the GPU relative to the camera origin.

| Field | Bytes | Meaning |
|---|---:|---|
| centre, m | 16 | relative to the moving origin; m in the same unit |
| spin vector, kind | 16 | spin along its axis; kind = hole, extended, tiled cluster |
| long axis on the sky, axis ratio q | 16 | projected once a frame (Schur complement, tested) |
| first term, count, cluster plane, group | 16 | terms live in one shared array |
| velocity, integrated radius | 16 | velocity for motion vectors and the moving-lens shift |
| largest bend, reach, metric id, spare | 16 | for the gate; the metric id selects a family from `cloud/metrics` |

**Extended mass is a sum of terms (w, s)**, each a cored steep ellipsoid (form SECONDHAND [2], Oguri 2021; the rest DERIVED and tested). With m̃ the ellipsoidal radius:

| Quantity | One term |
|---|---|
| Density | (w/π) (s² + r²)⁻² |
| Column | w / [2 (s² + x² + y²/q²)^{3/2}]; any segment closed too, so this **is** the dark matter view |
| Mass inside r | 2w [atan(r/s)/s − r/(r²+s²)] → rotation curve |
| Bend | with ψ = √(q²(s²+x²)+y²), P = (ψ+s)² + (1−q²)x², k = 4πwq/(sP): **(k x [q²(ψ+s)/ψ + 1 − q²], k y (ψ+s)/ψ)** |
| Part ahead of a camera with S to go | ½[1 + G(S)/G(∞)], G(z) = z·atan(r/s)/(s r) − atan(z/a)/a, r² = b²+z², a² = b²+s² |

About 25 operations a term, one square root, no logarithm or arctangent for a distant lens. The last row is exact for a round term and matches the continuous 3D field to 10⁻⁶ from inside a halo.

| Profile | Terms | Error in column / bend (DERIVED) |
|---|---:|---|
| NFW halo, 0.003 to 50 scale radii | 8 | 6% / 2% |
| | **12** | **0.35% / 0.09%** |
| | 16 | 0.06% / 0.02% |
| Hernquist bulge | 10 | 1.1% / 0.3% |
| Thin exponential disc (signed weights) | 8 | 2.5% of centre / 0.8% |
| Truncated isothermal member | 7 | ring radius within 2% (14 terms) |

Weights are non-negative except for the disc, so density cannot go negative. Oguri needs 13 terms for 1% and 44 for 10⁻⁴ (SECONDHAND [2]); we fit a shorter radius range, so the two are not like for like.

- **Masses come from the galaxy model**: `galaxyMass()` in `mass.ts:85` lists halo, bulge and discs. Fit terms once per galaxy on the CPU. Take the halo from DM 3.1, *not* from `halo.q`, whose own comment (`halo.ts:64`) warns that it implies negative density.
- **Subhaloes and cosmic web** use the same records. Filaments bend by about 4πΣ·width: far below a pixel, so they belong to the statistical shear, not the list.
- **Neutron stars, white dwarfs, planets:** kind = hole, with a surface inside. A neutron star's outside is Schwarzschild to first order in spin.

### 3.2 Rules along the ray

Let S = distance ahead to closest approach (negative once past), b = closest distance, r₀ = present distance.

| Case | Rule | Error (DERIVED) |
|---|---|---|
| **Weak hole or point** (b > 150 m) | turn by (2m/b)(1 + S/r₀), plus the same share of 15πm²/4b² and of the spin term; **place it r₀ ahead** | direction (128/3)(m/b)³; position of the outgoing ray 0.04 m at b = 200 m, from any camera distance |
| **Strong** (b < 150 m, or camera within 600 m) | exact curve to the sphere of 600 m, metric integrator inside, weak rule again on leaving, with S < 0 | about 4(m/R)² rad for sphere radius R: 1×10⁻⁵, 0.03 px |
| **Extended mass** | one bend at closest approach, times the part ahead | under 2% of the bend; the bend itself is seldom over a pixel |
| **Same-plane members** | summed at one point | exact |
| **Holes still ahead** | each leg is moved by their first-order curves as well | section 3.4 |

- **Why r₀.** The first-order path is y = −(2m/b)[r − r₀ + (s − s₀)S/r₀]. Its far asymptote meets the starting line at exactly s = r₀ ahead. A bend drawn at closest approach is wrong by up to 2m sideways and is undefined once the hole is behind.
- **Nothing is counted twice** because the bend is split along the ray, not between methods.
- **Entering the metric.** Weak space uses isotropic radius ρ, Kerr uses r = ρ[1 + 1/ρ + (1−a²)/4ρ²]. Directions are those of the local zero-spin frame. A backward ray sees the *opposite* spin.
- **Radius choice.** R = m√(4/(ε·pixel)); ε = 0.07 gives 390 m at 3024 px and 60°, 600 m leaves room for zoom. Scale both radii by √(zoom).
- **When it stops.** The bend is under 0.05 px beyond b = 2×10⁵ m. The ring is under a pixel when the camera is beyond 3×10⁷ m. From there a hole is only a brightness change on point stars (`cloud/microlensing`).
- **Cosmic distances:** a flat universe is flat in comoving coordinates, so the path stays straight there. A lens at redshift z enters with size and m multiplied by (1+z). Different source distances then get different bends with no ratio table.

**Carried along the path:** position, direction, two neighbouring-ray offsets (stretch matrix), frequency ratio, light time, transmittance. Light time: path length plus 2m ln[(r₀+S)(r₁+S₁)/b²] per weak mass, tested against integration to 0.2%. Frequency ratio: (photon energy in the gas frame)/(at the camera), one number per sample; weak potentials change it by 10⁻⁵ and may be dropped. Polarisation: weak bending leaves the angle alone; round a spinning hole the Walker–Penrose constant gives the rotation at two evaluations a ray (PRIOR, not built).

### 3.3 The integrated piece

The equations of BH 3.1 are cubic polynomials, so a tenth-order Taylor step costs only sums of products, and the same polynomial is the curve between steps.

Test: 6000 rays within 15 m of the hole, spin 0.9, seen from 60° (DERIVED). Error is on the screen in units of m; one pixel is 0.004 m when the camera is 10 m away and 0.4 m at 1000 m.

| Method | Mean steps / 99% | Operations a ray | Median error | 99% error | Same in 32-bit |
|---|---|---:|---:|---:|---|
| RK4, N = 6 | 9 / 24 | 1600 | 0.022 | 0.050 | yes |
| RK4, N = 10 | 15 / 41 | 2650 | 0.0022 | 0.0052 | yes |
| RK4, N = 15 | 23 / 61 | 3900 | 0.0004 | 0.0010 | yes |
| Taylor, 10⁻⁵ | 4.4 / 9 | 3800 | 0.0006 | 0.0036 | yes |
| **Taylor, 10⁻⁶** | **5.5 / 11** | **4700** | **0.00004** | **0.00024** | yes |
| Taylor, 10⁻⁸ | 8.7 / 18 | 7500 | 2×10⁻⁷ | 2×10⁻⁶ | 10⁻⁶ floor |

**Use RK4 N = 10 for the sky and Taylor 10⁻⁶ where gas is marched** or the camera is near. At equal work Taylor is about 10 times more accurate. Elliptic functions are exact but need branches and special functions on the GPU; use them as a CPU check. Our rays agree with a separate Kerr–Schild integration to 10⁻⁶ and with the independent tracer on `cloud/metrics` to 10⁻⁸ (spin 0, 0.9, 0.99; same fate for all 900 rays).

**No spin:** the far direction depends on one angle only. A 256-entry table is rebuilt each frame with about 9000 steps (a few pixels' worth of work) and is right to 10⁻⁶ rad (DERIVED). No stored 2D table is needed.

### 3.4 Several lenses

| Case | Treatment | Error against the continuous truth (DERIVED) |
|---|---|---|
| Extended masses at different distances | in order along the ray, each seeing the already bent ray | under 5% of the bend at a separation of 100+ scale radii; order of the *list* is irrelevant, order in *space* matters (both tested) |
| Hole in galaxy in cluster | three entries | under 0.05 px for real potentials (10⁻⁵). A hole in a potential well Φ bends more by a share Φ, which is left out |
| Two holes in line, 3000 m apart | own spheres in turn | median 0.11 px, 90% 0.38 |
| 30,000 m and more | same | median 0.03, 90% 0.04 |
| Closer than about 3000 m | **one common sphere**, optical medium: x″ = ∇(n²/2), n = (1+Σm/2ρ)³/(1−Σm/2ρ) | under 0.5 px against a finer run of *itself*. The metric is exact for one hole, approximate for two uncharged ones, and has no spin |
| Lens between camera and near objects, objects in front | the legs before the bend are straight, so foreground is untouched | exact |
| Camera inside the lens | part-ahead rules | 10⁻⁶ of the bend (halo), 0.1 px (hole) |

The medium form was checked on the exact two-hole solution that exists, a pair of extremal charged holes: it agrees with the tracer on `cloud/metrics` to 10⁻¹⁰, and one such hole casts a shadow of exactly 4 m (within 10⁻³). The uncharged pair agrees to 10⁻¹⁰ too, but both codes use the same approximate metric. Spinning binaries need the superposed metric from `cloud/metrics`.

### 3.5 What gets lensed

| Element | How | Notes |
|---|---|---|
| Gas and dust in the octree | the march walks the path's legs instead of one line | section 5. Stop at the first opaque surface as now |
| Near galaxies, nebulae | same march | a lens galaxy's own light is on the leg *before* its bend |
| Far catalogue galaxies | look up by direction and distance; filter with the stretch matrix (LE 3.3) | the catalogue is binned on the visible screen only (`light-cone.ts:154`). Bent rays look outside it, so **it needs bins on the whole sky** |
| Stars, clusters | exact points, several images (3.6) | never baked, never smeared |
| Planets, star surfaces | ray against sphere on each leg or knot chord | pictures 03 |
| The hole's own disc | marched between knots | section 6 |
| Deep field, microwave background, galactic foregrounds | direction of the last leg | background temperature × frequency ratio; the uniform sky stays uniform, tested |
| Dark matter view | closed column per leg | dark matter blocks nothing, so sum over legs |
| Lines, all bands | the path is colour-blind; only the ratio g acts, before band weights | plasma delay of radio waves is not included |
| Not lensed | cirrus and dust round the *observer*, telescope effects | they are in front |

### 3.6 Points
Trace the coarse grid once. Each vertex keeps its last leg (x, d). For a star at X the mismatch d − unit(X − x) is a small vector; an image lies in a grid triangle where three mismatches surround zero. Newton steps on the real path finish it. Flux = L/4π × (screen solid angle)/(area at the star facing the ray), which contains distance and magnification in one number.

Tested: positions and both images' brightness against the exact lens (total within 3×10⁻⁵ at a closest approach of 1400 m), one image mirrored, the same star drawn as a small ball within 1%, a star's true size capping its brightness at √(1+4/ρ²) within 1%, and 3721 stars behind a hole plus galaxy giving the light of the matching screen area within 2% (median of 12 shifted grids; a single grid can be 10% off when a star sits on a caustic). The solver's grid must have 5 or more cells across the ring (LE 3.4: start at 16).

### 3.7 Finding which rays need which lens
1. **CPU, once a frame.** For each octree node keep total mass M and bounding radius R. For a ray at distance D from the node's centre, all its lenses together bend by at most **4M/(D − R)**. Prune the node when that is below 0.05 px for the whole screen. This is conservative because no profile bends more than its whole mass at its nearest point. An extended lens also uses its own largest bend × D_ls/D_s.
2. Surviving lenses (normally 0, seldom over 16) get a **reach** on screen: the angle where their bend falls to 0.05 px. They are binned to 16 px tiles like light lists.
3. Tiles with an empty list use the present shader unchanged.

**Cost when nothing bends:** the CPU walk (a few hundred node tests) and **zero operations a pixel**, since the bent-path pipelines are not dispatched. That is a requirement, to be enforced by a frame-graph `enabled` test.

## 4. The stored sky

**Contents.** Six cube faces with equal-angle texels: light (rgba16float), transmittance (rgb10a2 or rgba8), mean inverse distance (in an alpha channel). Shells by distance, near over far. Stars, disc, companion, nearby gas and anything variable stay out and are drawn on top, dimmed by the path's transmittance.

**Test** (hole 60 m away, camera 9 kpc from a galaxy's centre, 360 × 225 px, one map texel per pixel; brightness error with a floor at 2% of the bright level; DERIVED):

| Case | RMS | Median | 99% |
|---|---:|---:|---:|
| Stored, away from the shadow edge (rays under 3 texels wide, 80% of picture) | 1.1% | 0.24% | 4.6% |
| Same with no hole at all | 1.1% | 0.21% | 4.5% |
| Stored, whole picture outside the shadow | 3.4% | 0.24% | 5.2% |
| *Marched* directly, one ray a pixel, whole picture | 2.2% | 0.08% | 2.5% |

- **Sharpness is not the limit.** Marching the real galaxy where the map is magnified (6%, 16% or 41% of rays) changed the error by less than 0.1%. A map with 2 or 3 texels a pixel side was *further* from the marched picture (1.5%, 2.2%). The reason is that our noise fades with footprint inside an exponential, which changes its mean. The remaining 1% is that filter fault, not the map. The engine must fade noise so that mean light is kept.
- **Rule:** march the real galaxy where the narrow side of the ray's footprint is under 0.1 texel. That was 6% of the picture here.
- **Shadow edge:** up to 16 samples along the wide side, coarsest level beyond, plain mean past the second ring.

**How far one map lasts** (same scene, nearest gas about 2 kpc; median error includes the 0.24% floor):

| Camera moved | Direction only: RMS / median | With stored distance |
|---|---|---|
| 1 pc | 1.25% / 0.38% | 1.25% / 0.36% |
| 10 | 1.8% / 0.83% | 1.27% / 0.42% |
| 30 | 4.3% / 2.1% | **1.43% / 0.67%** |
| 100 | 14% / 6.7% | 2.6% / 1.5% |

- **Refresh rule:** allowed move ≈ 0.015 × distance of the nearest stored matter. Without stored distance, a tenth of that.
- **Refresh without a seam.** Rebuild tiles in the background at the *predicted* camera, coarse level first. Swap a whole shell only when all its visible tiles are ready, and cross-fade over 8 frames. Both maps are then within the error above, so the fade moves nothing visible. Never mix ages inside a shell.
- **Rate.** A full rebuild is about two ordinary march frames. At 1 ms a frame it takes about 20 frames. Round a hole the camera moves under 10⁻⁸ of the allowed distance in that time. The limit appears only in fast flight: above about 0.045 × (nearest distance) a second, march instead.
- **Flicker along a path** (6 frames, 0.23° a frame): error 1.1–1.2% each frame, and it changes by the same 1.1% from frame to frame. So the error is grain, not a slow drift. The path was compared with one unfiltered ray a pixel, whose own grain is included.
- **Where the error sits** (picture sheet 09): in fine nearby gas away from the hole, locally up to 10%, as grain. One thin straight line of error at the lower right is unexplained; it may be a cube-face edge.
- **Memory** (DERIVED): 1.5 texels a picture pixel over all levels. At the march's half resolution on 3024 × 1890 that is 2.2 million texels, **26 MB a shell** at 12 bytes; two shells plus one being rebuilt about 80 MB. Eight bands instead of three about doubles the light part.
- **Near a star or planet** the same map serves unchanged; the ray is just straight.

## 5. Joining the march

| Place | Change |
|---|---|
| New passes after `cull-count`, before `dust-volume` (`frame-graph.ts:271, 281`) | `lens-grid` (trace every 8th pixel), `lens-refine` (trace cells that fail the check), `lens-images` (points), `stored-sky` (tile rebuild). All off when the lens list is empty |
| `dust-volume-march.wgsl:819` `ks_ray_geom_basic` | returns the leg for this pixel; `KsGeom` (806) gains leg count and first leg |
| `engine/volume/shaders/vt-sample.wgsl:451` `vt_begin`, `:486` `vt_next` | unchanged: call once per leg with that leg's origin, direction and `t1`. Accumulators `m_tau`, `m_emis`, `m_cross` run on across legs |
| `vt-traverse.wgsl:186` `vt_slab`, callers at march 1514–1640 | classification must take the **worst class over the legs**, else a bent ray is skipped as empty |
| `dust-volume-march.wgsl:109` `dv_froxel` | **Hidden trap.** Light is stored in a grid aligned with the screen. A bent leg leaves it, even behind the camera. Project the sample point into the grid; outside it read the tree's light pages (`vt_fetch_light`, `vt-sample.wgsl:350`) |
| `span_fp` 736, `fp0`, `fp_rate` | footprint from the stretch matrix: narrow side picks the level, never finer than the pages held. Prefetch by magnification |
| `tile-radiative-raster.wgsl:67` `dv_tau(t)` | t becomes distance along the path. A star image takes the path length of its own leg, so dust dims each image by its own route |
| `tile-cull-count.wgsl:148` | stars inside a lens reach are dropped here and drawn from `lens-images` |
| `sky-and-lensing.wgsl:80-107` | sky lookup uses the last leg's direction |
| `prev_a/b/t` (march 1000–1075) | section 7 |

Storage buffers stand at 6 of 8 in the march (`vt-traverse.wgsl:82`), so paths arrive as **sampled textures**.

```wgsl
struct Lens { c: vec3f, m: f32, spin: vec3f, kind: u32, axis: vec3f, q: f32,
              terms: vec4u, vel: vec3f, r_in: f32, bound: vec4f }
struct Leg  { o: vec3f, len: f32, d: vec3f, g: f32 }          // camera-relative
fn lens_bend(L: Lens, p: vec2f) -> vec2f                       // sum of terms
fn lens_point(L: Lens, x: vec3f, d: vec3f) -> vec4f            // turn, place = r0
fn metric_enter / metric_step / metric_place                   // from cloud/metrics
fn path_at(pix: vec2f) -> Path                                 // grid filter or refined texel
// march
for (var k = 0u; k < path.n; k++) { let g = leg_geom(path, k); /* existing body */ }
if (path.strong) { local_media(path.knots); }                  // disc, corona, near gas
colour += trans * stored_sky(path.dir, path.stretch);
```

**Data:** grid of 379 × 237 vertices × 32 bytes = 2.9 MB (last leg, distance, status). Refined texels at 8% of pixels × 32 bytes = 15 MB, or 4 MB at half resolution. Most rays have two legs; cap at four, plus the integrated piece.

**Precision.** 32-bit unit vectors step by 0.012–0.025″ (LE 3.5). Keep a bend as a small vector *added at the lookup*, relative to the source's own centre.

## 6. The disc and other gas near a hole

Samples go only where knots pass within 5 scale heights, spaced by height, by radius and by optical depth. Emission, absorption and a scattering source function (closed two-stream slab) act per sample in the gas's own frame; nothing multiplies RGB by a power of g.

RMS brightness error (thickness 0.05 r, spin 0.7, camera at 45 m; DERIVED):

| Samples per crossing → per ray | Part transparent, 60° | Opaque, 60° | Part transparent, 82° | Opaque, 82° |
|---|---:|---:|---:|---:|
| 6 → 15 | 1.8% | 3.0% | 3.2% | 11% |
| 8 → 19 | 1.1% | 1.7% | 3.0% | 12% |
| **16 → 32** | **0.4%** | **0.5%** | **1.0%** | 4.8% |
| 24 → 46 | 0.2% | 0.2% | 0.6% | 2.8% |
| 48 → 90 | 0.05% | 0.05% | 0.2% | 0.9% |

- Placing samples by height alone gave 10% (opaque, 60°, 8 per crossing) and 53% (82°). Adding optical depth and radius brought that to 1.7% and 12%.
- **An opaque disc seen edge-on is the hard case.** Below about 24 samples find the photosphere directly by inverting the Gaussian column.
- **Freed time buys:** the stored sky removes 49 gas samples a ray. That pays for 32 to 46 disc samples, so the disc reaches 0.5–1% error for the cost of the galaxy it replaced.
- **Rings:** rays crossing the disc plane twice or more fill 4.6% of the picture at 30 m and 0.4% at 100 m; three times or more 0.14% and 0.01%. Trace 4 to 16 rays a pixel only there.
- `cloud/disc-volume` owns the look of the disc. It plugs in as a local medium between knots.

## 7. Filtering and motion

- **Stretched footprint:** neighbouring-ray offsets go through each bend with the bend's derivative matrix (closed, tested) and through the strong piece as differences of grid neighbours. Use LE 3.3's widened Gaussian for lensed galaxies.
- **Motion vectors.** Each lensed image moves by (stretch matrix)⁻¹ × its source's own shift, plus the lens's motion. Tested to 2% on both images of a star. Using the lens's own depth would be wrong for everything behind it.
- **History.** Reject it where |det| < about 0.1, where the leg count or status changed, and across the shadow edge. A pixel's shift is held to one footprint. Upscalers call this a reactive mask (SECONDHAND [3]).
- **Reusing paths.** Rays depend only on camera, lens and metric. With a still camera the whole path set is kept while disc and gas change: tracing costs nothing. A moving camera re-traces the grid each frame; it is cheap enough that old paths need not be warped.
- **Sparse rays:** the march may run at any rate if it takes its path from the same grid. Never denoise across a change of status.

## 8. Light falling on things

| Case | Matters when | Cheapest honest form |
|---|---|---|
| Disc lit by itself | inside about 10 m, high spin: some percent of the light for no spin, a large share at 0.998 (PRIOR) | one table a spin: returned flux against radius, added to the disc's heating |
| Companion behind the hole as seen from the disc | binary aligned within the ring | the same point solver with the lit spot as camera |
| Gas behind the hole | within about 20 m | ignore; it is absorbed in the hot flow's own light |
| Gas anywhere else | never above 1% | straight light, as now |

Light pages in the tree stay unbent. This is an approximation and is only wrong within tens of m of a hole. Not built.

## 9. Where bending really shows

| Lens | Bend or ring | In a 60° view (79″ a pixel) |
|---|---|---|
| Milky Way type galaxy | at most 0.57″ (LE 1.4) | 0.007 px: never |
| Giant elliptical | 2.5″ | 0.03 px: never |
| Richest clusters | 43″ | 0.5 px: a faint shift, no arcs |
| Hole of mass M from distance r | ring √(4m/r) | over 1 px inside 3×10⁷ m |

- For a hole, 3×10⁷ m is **3 AU for 10 M☉** and **6 pc for Sgr A\***. The shadow passes 1 px at 2.7×10⁴ m: 400,000 km and 0.006 pc.
- Clusters and ring galaxies need a telescope view: 110″ and 11″ across in the pictures.
- **Exaggeration factor:** multiplies m in the lens record *for bending only*, 1 to 1000, off by default, with "Bending exaggerated ×N" on screen at all times. It must not touch rotation, the dark matter view or redshift. It makes physically false pictures.

## 10. Frame budget

Counts at 3024 × 1890 (5.7 M pixels, march at half resolution = 1.43 M rays), read as milliseconds at 1 trillion operations a second. **All are estimates.** The galaxy march is taken as 8.7 ms, the share left by the `engine-needs` brief.

Parts: tracing = rays traced × 2650; per-pixel path filter 80 operations; stored-sky lookup 150; disc sample 150; gate 0.

| Camera to hole | Rays traced | Path | Galaxy | Hole's surroundings | Sum |
|---|---:|---:|---:|---:|---:|
| No lens reaches the picture | 0 | 0 | 8.7 (march) | 0 | **8.7** |
| 3×10⁷ m, ring 1 px | none, weak rule in a few tiles | < 0.1 | 8.7 | point | **8.8** |
| 10⁵ m, whole screen weakly bent | none, weak rule 60 ops a pixel | 0.4 | 8.7, or 0.9 + 0.5 stored | point | **9 or 2** |
| 2×10⁴ m, shadow about 1 px | 2.4% | 0.8 | 0.9 stored + 0.5 marched | disc < 0.1 | **2.3** |
| 1000 m | 2.6% | 0.9 | 1.4 | 0.1 | **2.4** |
| 100 m | 3.6% | 1.0 | 1.4 | 0.7 (disc on 10% of rays) | **3.1** |
| 30 m, disc fills 60% | 7.5% | 1.6 | 1.4 | 4.1 at 32 samples | **7.1** |
| 6 m, disc everywhere | about 15% (EST) | 2.8 | 1.4 | 9.9 at 46 samples | **14** |
| At the horizon | Kerr–Schild rays, not built | – | – | – | – |

- Map refresh adds 1 ms while flying. Stars add about 0.3 ms if images are inverted on the grid and only those near the ring use real rays.
- Fixed costs outside this table (stars, telescope, display) must fit in the remainder: about 8 ms at the busiest usual view, 3 ms at 6 m. **6 m does not fit with 1 ms refresh and a full star field.** Use 24 samples there (EST 5 ms) or drop to a coarser disc grid.
- The rays-traced share was measured at 641 × 641. It should fall at higher resolution because cells get smaller against the picture.
- **Hand-over between marched and stored galaxy** is not tied to the hole. It follows the refresh rule in section 4, so it can happen anywhere.

**Shared rays, measured** (spin 0.9, accept a cell if linear and cubic filling agree to 0.5 footprint):

| Camera, field | Every 4th pixel: traced / worst | **Every 8th** | Every 16th |
|---|---|---|---|
| 30 m, 60° | 8.2% / 0.44 | **7.5% / 0.07** | 22% / 0.10 |
| 100 m, 60° | 6.9% / 0.63 | **3.6% / 0.08** | 9.3% / 0.08 |
| 1000 m, 20° | 6.5% / 0.17 | **2.6% / 0.27** | 8.1% / 0.09 |
| 20,000 m, 5° | 6.4% / 0.26 | **2.4% / 0.30** | 6.6% / 0.11 |

Worst error in pixel footprints; the 99% error is 0.03 or less at every 8th.

**Published real-time work** (all SECONDHAND; hardware differs, so not comparable)

| Work | Method | Reported |
|---|---|---|
| Bruneton 2020 | no spin, tables, star map | ~150 fps at 1080p, GTX 960; the same speed by direct steps would allow 25 of them [BH 35, 4] |
| Verbraeck & Eisemann 2021 | spinning, adaptive grid over the sky, reused as the camera turns | ~20 ms [BH 38, 5]; a later thesis builds grids up to 8× faster |
| GRay, Odyssey, GRay2 | research tracers | about 1 ns a step a ray on one GPU of their day [6] |
| Public WebGPU Kerr tracers | 40 to 48 steps, whole screen | 7 ms at 3456 × 2234 on an M3 Pro at 48 steps; another 19 ms at 1080p [7] |
| *Interstellar* | ray bundles, film | up to 100 hours for some frames [8] |

What none of these reports: gas from a surrounding galaxy, lenses of several kinds in one ray, or a shared path for stars, gas and sky. A few searches are weak evidence of novelty.

## 11. Remaining approximations

| Approximation | Size | Seen? |
|---|---|---|
| Strong/weak change | < 0.1 px (measured maximum) | no |
| Hole in a potential well | bend × 10⁻⁵ | no |
| Elliptical halo, partial bend with round share | under a pixel's bend to begin with | no |
| Filled-in rays | worst 0.3 footprint, 99% 0.03 | no |
| Stored sky | median 0.2–0.7% | under the usual 1% visibility step (PRIOR); 99% point of 4.6% may show in flat areas |
| Two close uncharged holes | metric itself approximate, no spin | wrong in detail near the pair; label |
| Dust opacity not re-evaluated at shifted wavelength | grows with \|g − 1\| | matters above ~0.1c or near the horizon |
| Moving lens | extra shift of order v/c × bend | no, below 0.01c |
| Unbent light on gas | section 8 | only within tens of m |

## 12. What we must build

Distances: F = far, M = ring visible, N = within 600 m. "Ours" is the reference code.

| Piece | In the code now | Missing | Inputs, seed | Memory | Cost | At | Needs | Cheapest that looks right → better |
|---|---|---|---|---|---|---|---|---|
| Delete private lenses | section 2 table | removal, presets as real scenes, golden pictures redone | – | saves 7 uniforms | saves up to ~700 ops a pixel | all | – | remove hidden 0.5″ lens first |
| Lens records and terms | `mass.ts:85`, `fields.ts:26-91` round only | fit, projection, ellipses | galaxy model, frame | 96 B a lens, 16 B a term | CPU, once a galaxy | all | DM halo | 8 terms → 12 |
| Gate and tile lists | none | node mass sums, bound, bins | octree | 0.1 MB | CPU ~10³ tests; 0 a pixel | all | records | whole-screen test → tiles |
| Path pass, weak rules | `planes.ts:51` CPU | GPU pass, legs | camera, lenses | 2.9 MB grid | 60–90 ops a lens a pixel | F, M | gate | one lens → sixteen |
| Integrated piece | `compact.ts` tests only | metric interface, Taylor and RK4 steps | m, spin | – | 2650–4700 a ray | N | `cloud/metrics` | no spin with 1D table → Kerr |
| Grid and refine | none | two passes | path | 4–15 MB | 2.4–7.5% of rays | M, N | path | every 8th |
| March over legs | march 819, 1514; `vt-sample` 451 | leg loop, worst-class rule, light lookup off screen | path | textures | + one slab test a leg | M, N | path | two legs → four |
| All-sky far galaxies | `light-cone.ts:154` screen bins | cube bins, stretched filter | catalogue seed | 16 MB cap holds | ~150 a source | M, N | path | visible faces only |
| Point images | star pass, `PointSource` | triangle bins, solver, caps | star tree | ~2 MB | 300 an image; 24,000 near the ring | M, N | grid | grid inverse → Newton on rays |
| Stored sky | none | bake, tiles, shells, refresh | frame, camera | 26 MB a shell | 150 a lookup, 1 ms refresh | all near holes, stars, planets | march | one shell, no distance → two with |
| Local media at knots | none | disc, corona, near gas between knots | disc record | small | ~150 a sample | N | `cloud/disc-volume` | thin sheet → 32 samples |
| Clusters | none | members from LE 1.2, tile polynomials | cluster seed | 12 numbers a tile | 400–600 a pixel (LE 3.6) | telescope views | records | direct sum in small views |
| Motion, history | running mean, `prev_*` | per-image vectors, rejection | path | 8 MB | ~40 a pixel | M, N | path | reject all → vectors |
| Close pairs | none | medium integrator | two records | – | ~90 a step for two holes, 30–100 steps | N | path | static → spinning, moving |
| Exaggeration factor | sliders | label and factor | user | – | 0 | F | records | – |

**Build order**
1. Delete the hidden and screen-space lenses. Visible fault today, saves time.
2. Records, gate, weak path, sky lookup. Real clusters and rings appear in telescope views.
3. March over legs, with the light-lookup fix. Gas behind lenses bends.
4. Metric piece, grid and refine; point images. A quiet hole is complete.
5. Stored sky.
6. Local media (disc), rings at higher rate.
7. History, close pairs, polarisation, camera through the horizon.

## 13. Joining the other branches

State on 23 Dec 2026: `cloud/compact-objects` has a document and code. `cloud/metrics` has code and tests but no document yet. **`cloud/engine-needs` had not been pushed**, so its part is what we need from it.

**`cloud/compact-objects`** uses the same equations and state. To join:
- **Radius and tails.** It integrates inside 100 m with tail bends (3/b)[2/3 − c + c³/3]; ours uses 600 m and the first-order curve. Its own table shows a worst error of 0.0017 rad (4 px) at 100 m and 2×10⁻⁴ at 300. Take our spheres. Its tail is in Schwarzschild radius, ours in isotropic: never mix them.
- **Bend place.** It bends a missed ray at closest approach. Use r₀ ahead instead.
- **Several holes.** Its sideways shift is the same effect as our leg correction, which also carries the slope. Its product of indices and our sum agree for one hole; test which is nearer the truth for two.
- **Sign.** Its `lam` belongs to the photon; ours to the backward ray. They differ by a minus sign, as do disc speeds in `disc.py`.
- **Stars.** Its no-spin table is a good first guess for our solver.
- Its `visit(i, s)` steps are our knots: discs and hot flow can move over unchanged.

**`cloud/metrics`** holds a general tracer (the truth), a fast separable form and about 25 space-times. `check_against_metrics.py` compares it with ours. To join:
- **Same fast form.** Its `fast.py` has our equations with general coefficients: u″ a cubic (Kerr, charge, NUT, Λ, acceleration), direction terms quadratic in z. **Our Taylor step carries over**, since it needs only polynomials; the NUT cross term adds one more product. That family would then cost what Kerr costs. Not built.
- **Interface.** Its `launch` and `place` are our enter; add a *leave* that returns isotropic-like position and local direction at the sphere. Our weak rule must read mass, spin and the second-order coefficient (15π/4 for Schwarzschild) from the metric record, else a charged or deformed hole shows a seam. Its flag `flat` must switch the weak rule off.
- **Radius.** Its chart is Boyer–Lindquist for spinning holes and isotropic for `weak` and pairs. Convert as in 3.2.
- **Ray sense.** It keeps the true spin and gives the photon p_t > 0; we reverse the spin. Only one may live in the engine; its form is easier to extend.
- **Not flat far away** (de Sitter forms, Taub–NUT, Melvin): no weak rule. The comoving frame already holds the expansion, so use plain Kerr there.
- **Wormholes** end in its status `FARSKY`: the path must carry a *universe number* that picks the stored sky and octree root.
- **Moving pairs** (`binary`) take time as an input. The path then needs light time at entry, which it carries.

**`cloud/engine-needs` should plan for:** four passes, 40–100 MB, sampled textures for paths, a march that accepts several legs, light lookup outside the screen, and a page prefetch by magnification.

**`cloud/nested-frames`** gives the moving origin. A path crosses frames: store each leg's origin relative to the camera, and noise addresses by frame. **`moving-observer` (brief only)** sets the camera's speed; the path takes the direction after aberration and never needs to know.

## 14. Weakest points
- No GPU timing. The budget rests on an assumed rate, and branching near the shadow may cost more than counted.
- The camera cannot cross the horizon here. It needs Kerr–Schild rays.
- Two uncharged holes: approximate metric, no spin. The integrator is checked, the metric is not.
- The stored sky was tested on one smooth galaxy at low resolution, outside its disc. A camera inside a dusty disc, with matter parsecs away, needs its own test and probably a third shell.
- Cluster tile seams, stretched filtering at cusps and history rejection are designed, not tested.
- Sources could not be opened. Every published number here needs one look at the paper.

## 15. Reference code

`python3 -m pytest tests` in the folder (31 tests, about 90 s on 4 cores). Clear `__pycache__` after editing a kernel: compiled copies do not notice changes in other files.

| File | Holds | Exact or approximate |
|---|---|---|
| `masses.py` | terms, fits, projection, columns | exact for the sum; fit errors in 3.1 |
| `metrics.py` | Kerr (two integrators), Kerr–Schild check, several static holes | exact equations; two uncharged holes approximate |
| `path.py` | the bent path, light time, image motion | errors in 3.2 and 3.4 |
| `points.py` | star images, small-ball check | exact to the solver's tolerance |
| `scene.py` | galaxies, clouds, disc, spheres, sky, marcher | shapes are stand-ins; brightness relative |
| `cluster.py` | clusters and rings in comoving space | same path |
| `storedsky.py`, `study_*.py`, `speed.py` | experiments; numbers in `results/` | – |
| `check_against_metrics.py` | comparison with `cloud/metrics` | – |
| `sheets.py` | pictures | – |

## 16. Sources

**1** M3 GPU: [flopper.io](https://flopper.io/gpu/apple-m3/spec-sheet), [gpu-monkey](https://www.gpu-monkey.com/en/gpu_group-apple_m3_10_gpu) · **2** Oguri 2021, [PASP](https://iopscience.iop.org/article/10.1088/1538-3873/ac12db), arXiv 2106.11464 · **3** [AMD FSR manual](https://gpuopen.com/manuals/fsr_sdk/techniques/super-resolution-temporal/) · **4** Bruneton 2020, [2010.08735](https://arxiv.org/html/2010.08735v1) · **5** Verbraeck & Eisemann 2021, [TU Delft](https://graphics.tudelft.nl/Publications-new/2020/VE20); [thesis on discs](https://repository.tudelft.nl/record/uuid:c6d7bdd8-6714-44fd-8fff-67f1d68c1173) · **6** GRay, [1303.5057](https://arxiv.org/pdf/1303.5057); Odyssey, 1601.02063; GRay2, 1706.07062 · **7** project pages found by one search, e.g. [kerr-black-hole](https://github.com/SkyWalkerPS/kerr-black-hole); no code read or run · **8** James 2015, [1502.03808](https://arxiv.org/abs/1502.03808); render time from [Digital Trends](https://digitaltrends.com/movies/oscar-effects-interstellar-vfx)

Series 4, 15π/4, 128/3 and the spin term: [1906.02414](https://arxiv.org/pdf/1906.02414), [0908.0085](https://arxiv.org/pdf/0908.0085) (SECONDHAND, confirmed here by integration). Two charged holes: 1603.04469, 1807.10741. Superposed binary metric: [2403.13308](https://arxiv.org/html/2403.13308v1). Lens facts: LE section 6.

**Downloads to ask for:** none needed. Access to arxiv.org from cloud sessions would let the SECONDHAND rows be checked.
