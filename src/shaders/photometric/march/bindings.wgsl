// What the march reads and writes: the picture's uniforms, stars, planes, the row of this dispatch. Part of dust-volume-march.wgsl.
@group(0) @binding(0) var<uniform> obs: ObsUniform;
@group(0) @binding(1) var<uniform> clips: array<DustClip,4>;
@group(0) @binding(6) var<storage, read> cluster_sed: array<vec4f>;
@group(0) @binding(9) var s_lv: sampler;
// Band SEDs of the stellar populations (stellar-spectra.wgsl; spectrum()).
@group(0) @binding(10) var<storage, read> peak: array<u32, 256>;
@group(0) @binding(12) var out_a: texture_storage_2d<rgba32float, write>;
@group(0) @binding(13) var out_b: texture_storage_2d<rgba32float, write>;
@group(0) @binding(14) var out_t: texture_storage_2d<rgba32float, write>;
// The star map: the disc's in-plane modulation (stellar_disc_surface) over
// the galaxy box (half-size clips[0].cfg.w), box-filtered mips.
@group(0) @binding(20) var t_star: texture_2d_array<f32>;
@group(0) @binding(21) var s_star: sampler;
@group(0) @binding(33) var t_star_layers: texture_2d_array<f32>; // physics/stellar-layers.ts
// Temporal accumulation (DustVolume.encode). jit.xyz = this frame's point
// of the Halton(5, 2, 3) sequence (step, x, y in [0, 1)), rotated per texel by
// dv_jitter; jit.w = weight of this frame in the running mean (1 for a
// frame that reads no mean: the first after a change, which the spatial
// pass then resolves, or a frame for the reconstruction). cfg.x = the
// field filter as a fraction of the step (0.12 on a resolved first frame,
// 0.03 on frames that are averaged); cfg.y = step length scale (1 marches
// every step; the reconstruction may take fewer samples); cfg.z and cfg.w = how
// many times a step's dust is read (dv_reads).
struct DvAcc {
  jit: vec4<f32>,
  cfg: vec4<f32>,
  // xyz = the origin of this uniform's camera less the origin the tree is seen from. Zero but for a closure
  // page, which keeps its own camera while the live one moves on.
  at: vec4<f32>,
  // Cones an opaque body near by fills: axis, cosine (0 = none). Nothing behind it is marched.
  hidden: array<vec4<f32>, 2>,
  // x = half-resolution texels across a cell of the regions' light (region_froxel). yz = share and most of the dust reads inside a region.
  cell: vec4<f32>,
  // For depth shells (volume/shells.ts): spheres about a point, less the origin the tree is seen from. The ray begins where it leaves `range`
  // if its w is below 0 (radius -w), ends there if above, and ends where it leaves `until` (w above 0). at.w = 1: only
  // texels the frame before left at a column below 0 are marched.
  range: vec4<f32>,
  until: vec4<f32>,
}
@group(0) @binding(26) var<uniform> u_acc: DvAcc;
// The frame before: a, b and t as its layers.
@group(0) @binding(27) var last_frame: texture_2d_array<f32>;
// 64 x 64 tiled blue-noise ranks, two u16 per word, row-major
// (tools/bake-blue-noise.py).
@group(0) @binding(31) var<uniform> u_blue: array<vec4<u32>, 512>;
// Where this ray's light comes from, for what keeps it (docs/reconstruction.md):
// x = mean depth of compact sources (clusters, regions), y = their light, z = all
// light, w = its mean depth (as the knots' depths). Not accumulated.
@group(0) @binding(30) var out_d: texture_storage_2d<rgba32float, write>;

// First row of this dispatch. A march longer than one submit's GPU budget
// runs as row bands (DustVolume.encode); a whole march is band 0 at row 0.
@group(2) @binding(0) var<uniform> band: vec4<u32>;
