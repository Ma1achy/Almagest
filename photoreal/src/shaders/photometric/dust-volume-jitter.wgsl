// The volume march's ONE jitter function (shared contract with the
// reconstruction, perf/reconstruct): replace this file wholesale to change
// the pattern; the march only calls dv_jitter.
//   dv_jitter(g) -> (step offset, pixel offset x, pixel offset y), each in [0, 1)
//   for half-resolution texel g of this frame. It may read the march's
//   u_acc (group 0 binding 26: jit = this frame's sequence point) and
//   u_blue (binding 30: 64 x 64 blue-noise ranks, 16 bit).
// Current pattern: .x rotates by the blue-noise mask; .yz still rotate by
// the texel's place in a 2 x 2 tile (a period-2 lattice the reconstruction's
// spatiotemporal blue noise replaces).

// This frame's jitter for one texel: the frame's low-discrepancy point
// rotated per texel (Cranley-Patterson), so each texel's 16 accumulated
// frames stay stratified. The pixel offsets rotate by the texel's place in a
// 2 x 2 tile (4 points of the same R3 sequence), whose period-2 error the
// first frame's 3 x 3 tent (dust-volume-spatial.wgsl) weights equally. The
// step offset rotates by a tiled blue-noise mask, so no row of rays puts its
// samples at one place in the step.
fn dv_jitter(g: vec2<u32>) -> vec3<f32> {
  let i = f32((g.x & 1u) + 2u * (g.y & 1u));
  let r = fract(vec3<f32>(0.8191725, 0.6710436, 0.5497005) * i);
  let k = (g.y % 64u) * 64u + g.x % 64u;
  let rank = (u_blue[k / 8u][(k / 2u) % 4u] >> (16u * (k % 2u))) & 0xffffu;
  let blue = (f32(rank) + 0.5) / 4096.0;
  return fract(u_acc.jit.xyz + vec3<f32>(blue, r.y, r.z));
}

