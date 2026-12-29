// The volume march's sample jitter, shared by every march that feeds the
// reconstruction (docs/volume-reconstruction.md). The march only calls
// dv_jitter, which reads the march's u_acc (group 0 binding 26: jit = this
// frame's point) and u_blue (binding 31: 64 x 64 blue-noise ranks, 16 bit).
//
// Per frame, one point of a Halton sequence (DustVolume dvJitter): the
// step offset along the ray in base 5, the ray's position inside its
// 2 x 2 pixel block in bases 2 and 3. Per texel, that point is rotated
// (Cranley-Patterson) by a 64 x 64 blue-noise mask, read at a different
// toroidal shift for each dimension so the three are decorrelated. Each
// texel's frames still stratify its step and its pixel block, and
// neighbouring texels sample different places, so the error of one frame
// is fine blue grain with no period. (Rotating by the texel's place in a
// 2 x 2 tile instead gave every block the same four positions: a 4-pixel
// dot lattice that accumulation froze into the converged image.)

const DV_BLUE: u32 = 64u;

// Index into the mask for texel g and dimension d (0 step, 1 x, 2 y).
fn dv_blue_index(g: vec2<u32>, d: u32) -> u32 {
  let shift = array<vec2<u32>, 3>(vec2<u32>(0u, 0u), vec2<u32>(23u, 41u), vec2<u32>(47u, 13u));
  let q = (g + shift[d]) % DV_BLUE;
  return q.y * DV_BLUE + q.x;
}

// This texel's jitter: the frame's point rotated by its blue-noise values
// (ranks 0..4095 per dimension).
fn dv_texel_jitter(frame: vec3<f32>, ranks: vec3<u32>) -> vec3<f32> {
  return fract(frame + (vec3<f32>(ranks) + 0.5) / f32(DV_BLUE * DV_BLUE));
}

// This frame's jitter for one texel: (step offset, pixel offset x, pixel
// offset y), each in [0, 1).
fn dv_jitter(g: vec2<u32>) -> vec3<f32> {
  if (u_acc.at.w > 0.0) { dust_ray = u_acc.at.w; }
  var r: vec3<u32>;
  for (var d = 0u; d < 3u; d++) {
    let k = dv_blue_index(g, d);
    r[d] = (u_blue[k / 8u][(k / 2u) % 4u] >> (16u * (k % 2u))) & 0xffffu;
  }
  return dv_texel_jitter(u_acc.jit.xyz, r);
}
