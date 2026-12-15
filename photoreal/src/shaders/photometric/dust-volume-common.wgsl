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
// Fixed point of the atomic extinction accumulator (tau_V per scene unit).
const DV_EMIT_COUNTS: f32 = 4194304.0;
// Stored emission = emissivity * 2048 / (brightest single-packet voxel
// emissivity of this level and every coarser one), so a level and the
// coarser levels it pulls down both fit f16 with 30x headroom, and the
// faint end reaches 3e-11 of the peak.
const DV_EMIT_STORE: f32 = 2048.0;
const DV_FIXED: f32 = 4096.0;
// z voxel relative to the xy voxel: discs are thin. Packets route by their
// largest (in-plane) axis, so a flat dust packet sits where the xy voxel is
// about its width; 1/16 keeps three z voxels per vertical sigma there
// (a 120 pc thick packet on a 590 pc level gets 37 pc z voxels). At 1/4
// the layer was smeared over 150 pc voxels: seen from inside the disc,
// a lane opaque to |b| ~ 4 deg and trilinear terraces in latitude.
const DV_ZRATIO: f32 = 0.0625;

struct DustClip {
  lv: array<vec4<f32>, 6>, // xyz = minimum corner (galaxy frame), w = xy voxel size
  cfg: vec4<f32>,          // x = levels, y = enabled, z = emission on (1) or off (0), w = unused
}

fn dv_size(v: f32) -> vec3<f32> {
  return vec3<f32>(f32(DV_N) * v, f32(DV_N) * v, f32(DV_NZ) * v * DV_ZRATIO);
}

fn dv_uvw(lv: vec4<f32>, p: vec3<f32>) -> vec3<f32> {
  return (p - lv.xyz) / dv_size(lv.w);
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
