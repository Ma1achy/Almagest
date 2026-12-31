@group(0) @binding(8) var<uniform> blue_ranks: array<vec4u, 512>;

// source: Ulichney (1993), void and cluster, for the ranks over the picture; van der Corput (1935) over the rounds
fn grain_ray_start(px: u32, py: u32, round: u32) -> f32 {
  let at = (py & 63u) * 64u + (px & 63u);
  let rank = (blue_ranks[at >> 3u][(at >> 1u) & 3u] >> (16u * (at & 1u))) & 0xffffu;
  return fract((f32(rank) + 0.5) / 4096.0 + f32(reverseBits(round) >> 8u) / 16777216.0);
}
