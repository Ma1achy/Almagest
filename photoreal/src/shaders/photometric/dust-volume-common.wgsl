// Dust as one continuous volume (DESIGN: /dust-field). Dust packets keep their
// identity as data, but no packet is shaded as its own chord. Their smooth
// envelopes are deposited into a camera-centred clipmap of nested 3D grids
// and a per-pixel march integrates one continuous field.
//
// Level l covers an axis-aligned box from `lv[l].xyz` with xy voxel `lv[l].w`
// and half that in z (DV_N x DV_N x DV_NZ voxels). Each level doubles the one
// inside it. After the resolve every level holds the whole field at its own
// resolution (coarser levels pulled down), so the march reads one or two.

const DV_N: u32 = 128u;
const DV_NZ: u32 = 64u;
const DV_LEVELS: u32 = 6u;
const DV_CLOUDS: u32 = 68u;
// Fixed point of the atomic extinction accumulator (tau_V per scene unit).
const DV_EMIT_COUNTS: f32 = 4194304.0;
// Stored emission = emissivity * 2048 / (brightest single-packet voxel
// emissivity of this level and every coarser one), so a level and the
// coarser levels it pulls down both fit f16 with 30x headroom, and the
// faint end reaches 3e-11 of the peak.
const DV_EMIT_STORE: f32 = 2048.0;
const DV_FIXED: f32 = 4096.0;
// Smallest packet axis the deposit takes (scene units): only a guard
// against degenerate scales, far under any level's voxel.
const DV_MIN_SCALE: f32 = 1e-6;
// z voxel relative to the xy voxel, per level: discs are thin. Packets route
// by their largest (in-plane) axis, so a flat dust packet sits where the xy
// voxel is about its width. The three coarsest levels share one z voxel
// (37 pc for the Milky Way), three per vertical sigma of the diffuse layer;
// at a fixed 1/4 the coarsest smeared it over 150 pc voxels (seen from
// inside the disc: a lane opaque to |b| ~ 4 deg). The finer levels keep 1/4
// so their boxes stay thick enough for a ray leaving the plane at a few
// degrees to stay in fine voxels.
const DV_ZR = array<f32, 6>(0.25, 0.25, 0.25, 0.25, 0.125, 0.0625);
fn dv_zr(l: u32) -> f32 { return DV_ZR[min(l, 5u)]; }

struct ArmRow {
  phase: array<vec4f, 2>,
  shock: vec4f,
}
struct DustClip {
  lv: array<vec4<f32>, 6>, // xyz = minimum corner (galaxy frame), w = xy voxel size
  cfg: vec4<f32>,          // x = levels, y = enabled, z = emission on (1) or off (0), w = named clouds
  // Local Bubble (subsystems/local-ism.ts): [0] xyz centre, w in-plane
  // semi-axis; [1] x vertical semi-axis, y interior density (1 = none).
  // For gas packets [1].xz hold north/south heights, w shell/radius.
  cav: array<vec4<f32>, 2>,
  // Named clouds (cfg.w of them, subsystems/local-ism.ts), four rows each:
  // centre and tau_V0 / s_min, then the axes over their sigmas.
  clouds: array<vec4<f32>, 272>,
  solar: array<vec4f, 3>, // midplane densities, inverse heights, (z0, enabled, mixing sigma, _)
  bar: vec4f,
  bulge: vec4f,
  disc: vec4f,
  shape: vec4f,
  spheroid: vec4f, // b_n, inner slope, luminosity normalization, placed system flag
  arms: array<ArmRow, 256>,
  halo: vec4f,
  halo_fit: vec4f,
}

// Density multiplier of the cavity around the Sun: the interior floor
// inside the ellipsoid, rising to 1 across its walls (0.8-1.2 of the radius).
fn dv_cavity(p: vec3<f32>) -> f32 {
  let c = clip.cav[0];
  let h = clip.cav[1];
  if (h.y >= 1.0) { return 1.0; }
  let d = p - c.xyz;
  if (h.w > 0.) {
    // Match gas_bubble in dust-density.wgsl after voxel interpolation.
    let r = length(vec2f(length(d.xy) / c.w, d.z / select(h.z, h.x, d.z > 0.)));
    if (r == 0.0) { return 0.0; }
    let offset = length(d) * (1.0 - 1.0 / r);
    let half_width = 0.5 * c.w * h.w;
    return smoothstep(-half_width, half_width, offset);
  }
  let q = sqrt(dot(d.xy, d.xy) / (c.w * c.w) + d.z * d.z / (h.x * h.x));
  return mix(h.y, 1.0, smoothstep(0.8, 1.2, q));
}

// Every importer declares `clip: DustClip`.
fn dv_vox(l: u32) -> vec3<f32> {
  let v = clip.lv[l].w;
  return vec3<f32>(v, v, v * dv_zr(l));
}
fn dv_size(l: u32) -> vec3<f32> {
  return dv_vox(l) * vec3<f32>(f32(DV_N), f32(DV_N), f32(DV_NZ));
}

fn dv_uvw(l: u32, p: vec3<f32>) -> vec3<f32> {
  return (p - clip.lv[l].xyz) / dv_size(l);
}

fn dv_index(x: u32, y: u32, z: u32) -> u32 {
  return (z * DV_N + y) * DV_N + x;
}

// Occupancy bricks of 8^3 voxels (dilated by one voxel) let the march jump
// over empty space: 16 x 16 x 8 bricks per level.
const DV_BRICK: u32 = 8u;
const DV_BRICKS_XY: u32 = 16u;
const DV_BRICKS_Z: u32 = 8u;
const DV_BRICKS: u32 = 2048u;

fn dv_brick_index(l: u32, b: vec3<i32>) -> u32 {
  return l * DV_BRICKS + (u32(b.z) * DV_BRICKS_XY + u32(b.y)) * DV_BRICKS_XY + u32(b.x);
}

// Stellar layers share the dust levels’ xy spacing. Let z grow with radius
// instead of capping it at the gas scale height. This keeps the halo,
// peanut and thick disc above and below the absorbing slab.
fn dv_aspect(l: u32, stars: bool) -> f32 {
  // The inner four boxes resolve the thin sheet. Double the aspect on
  // each outer level to include polar rings and inclined tidal debris.
  let ratio = array<f32,6>(.5,.5,.5,.5,1.,2.);
  return select(dv_zr(l), ratio[min(l,5u)], stars);
}
fn dv_grid(l: u32, stars: bool) -> vec4f {
  let b = clip.lv[l];
  // Fixed concentric grids keep the steep central profile resolved
  // from every direction, independent of the gas clipmap pivot.
  return select(b, vec4f(-vec3f(64,64,32.*dv_aspect(l,true))*b.w, b.w), stars);
}
fn dv_cell(l: u32, stars: bool) -> vec3f {
  return clip.lv[l].w * vec3f(1, 1, dv_aspect(l, stars));
}
fn dv_coords(l: u32, p: vec3f, stars: bool) -> vec3f {
  return (p - dv_grid(l, stars).xyz) / (dv_cell(l, stars) * vec3f(128,128,64));
}

// The halo is thicker than the disc clipmap. Its own world-space
// extent follows the same centre for both the source and view columns.
fn halo_extent(radius: f32, agn: f32) -> vec3f {
  return vec3f(vec2f(max(radius, 4.8)), 1.15 + 1.10 * smoothstep(0., .04, agn));
}
