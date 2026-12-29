// The stellar grid (until S3): nested 3D grids of unresolved starlight,
// concentric on the galaxy, one per level (DV_N x DV_N x DV_NZ voxels; xy
// voxel lv[l].w, z voxel that times dv_aspect). The deposit adds the
// stellar packets, the resolve pulls coarser levels down and adds the
// analytic stellar density, and the march integrates it along each ray.
// Dust and gas are fields in the brick tree (volume/vt-sample.wgsl).

const DV_N: u32 = 128u;
const DV_NZ: u32 = 64u;
const DV_LEVELS: u32 = 6u;
// Galaxies a scene may hold; the star map keeps the layer of system s at s + this.
const DV_SYSTEMS: i32 = 4;
// Fixed point of the atomic emission accumulator.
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

struct ArmRow {
  phase: array<vec4f, 2>,
  ages: vec4f, // light shape and arm depth of the stars over and under 1 Gyr (stellar-volume.ts)
}
struct DustClip {
  lv: array<vec4<f32>, 6>, // w = xy voxel size; xyz = [0..2] scene to galaxy axes, [3] galaxy centre, [4] centre less the camera origin
  cfg: vec4<f32>,          // x = levels, y = enabled, z = galaxies, w = radius the starlight ends inside
  bar: vec4f,
  bulge: vec4f,
  disc: vec4f,
  shape: vec4f,
  spheroid: vec4f, // b_n, inner slope, luminosity normalization, placed system flag
  arms: array<ArmRow, 256>,
  halo: vec4f,     // half-light radius, flattening, index; w = the bulge's density at its edge
  halo_fit: vec4f, // b_n, inner slope, luminosity normalization, density at the edge
  // By the root of distance over the near stars' reach (shape.w = 1 / reach, 0: none
  // drawn): yz = share of the knots' and skirt's light still in the field.
  near: array<vec4f, 16>,
}

// Every importer declares `clip: DustClip`.
fn dv_index(x: u32, y: u32, z: u32) -> u32 {
  return (z * DV_N + y) * DV_N + x;
}

// Stellar layers share the dust levels’ xy spacing. Let z grow with radius
// instead of capping it at the gas scale height. This keeps the halo,
// peanut and thick disc above and below the absorbing slab.
fn dv_aspect(l: u32, stars: bool) -> f32 {
  // The inner four boxes resolve the thin sheet. Double the aspect on
  // each outer level to include polar rings and inclined tidal debris.
  let ratio = array<f32,6>(.5,.5,.5,.5,1.,2.);
  return ratio[min(l,5u)];
}
fn dv_grid(l: u32, stars: bool) -> vec4f {
  let b = clips[0].lv[l];
  // Fixed concentric grids keep the steep central profile resolved
  // from every direction, independent of the gas clipmap pivot.
  return vec4f(-vec3f(64,64,32.*dv_aspect(l,true))*b.w, b.w);
}
fn dv_cell(l: u32, stars: bool) -> vec3f {
  return clips[0].lv[l].w * vec3f(1, 1, dv_aspect(l, stars));
}
fn dv_coords(l: u32, p: vec3f, stars: bool) -> vec3f {
  return (p - dv_grid(l, stars).xyz) / (dv_cell(l, stars) * vec3f(128,128,64));
}

var<private> stellar_sys:u32;
// A catalogue point (scene frame) in galaxy i's frame.
fn local_position(i:u32, p:vec3f)->vec3f{ return clip_axes(i,p-clips[i].lv[3].xyz); }
// The same for an offset from the camera origin, as the march's points are.
fn view_position(i:u32, p:vec3f)->vec3f{ return clip_axes(i,p-clips[i].lv[4].xyz); }
fn clip_axes(i:u32, d:vec3f)->vec3f{
 return vec3f(dot(d,clips[i].lv[0].xyz),dot(d,clips[i].lv[1].xyz),dot(d,clips[i].lv[2].xyz));
}
