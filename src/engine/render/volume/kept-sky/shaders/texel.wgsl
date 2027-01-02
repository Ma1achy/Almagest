// light in three bands with one exponent, what passes as the root of its depth, and one over the distances of glow and dust
struct SkyTexel { light: vec3f, passes: vec3f, glowNear: f32, dustNear: f32 }

const SKY_DEEPEST: f32 = 16.0;

fn sky_pack(texel: SkyTexel) -> vec4u {
  let light = max(texel.light, vec3f(0.0));
  let most = max(light.x, max(light.y, light.z));
  let exponent = select(0, i32(floor(log2(max(most, 1e-37)))) + 1, most > 1e-37);
  let share = select(vec3f(0.0), light * exp2(-f32(exponent)), most > 1e-37);
  let root = sqrt(clamp(-log(max(texel.passes, vec3f(1e-30))) / SKY_DEEPEST, vec3f(0.0), vec3f(1.0)));
  let depth = vec3u(round(root * vec3f(2047.0, 2047.0, 1023.0)));
  let parts = vec3u(round(clamp(share, vec3f(0.0), vec3f(1.0)) * 65535.0));
  return vec4u(parts.x | (parts.y << 16u), (parts.z << 16u) | u32(exponent + 256),
    depth.x | (depth.y << 11u) | (depth.z << 22u), pack2x16float(vec2f(texel.glowNear, texel.dustNear)));
}

fn sky_unpack(words: vec4u) -> SkyTexel {
  let share = vec3f(f32(words.x & 65535u), f32(words.x >> 16u), f32(words.y >> 16u)) / 65535.0;
  let root = vec3f(f32(words.z & 2047u), f32((words.z >> 11u) & 2047u), f32(words.z >> 22u)) / vec3f(2047.0, 2047.0, 1023.0);
  let near = unpack2x16float(words.w);
  return SkyTexel(share * exp2(f32(i32(words.y & 65535u) - 256)), exp(-SKY_DEEPEST * root * root), near.x, near.y);
}
