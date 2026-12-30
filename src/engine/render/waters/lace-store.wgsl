var<private> laceFirst: u32;
fn lace_level(i: u32) -> f32 { return volume_store[laceFirst + (i >> 2u)][i & 3u]; }

// source: makers/land/sea/lace.ts, padded thresholds then three moments per texel summed over preceding levels.
fn lace_cell(z: u32, c: vec2i) -> vec3f {
  let n = 1024u >> z;
  let first = 892u + 4u * (1024u * 1024u - n * n);
  let i = first + 3u * (u32(c.y) * n + u32(c.x));
  return vec3f(lace_level(i), lace_level(i + 1u), lace_level(i + 2u));
}
