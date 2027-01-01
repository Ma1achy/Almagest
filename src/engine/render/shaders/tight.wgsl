// source: Ward (1991), Real Pixels, a colour as three mantissas over one exponent; here of fourteen bits each and nine, for all that a number of 32 bits can hold, with thirteen bits free
fn tight(rgb: vec3f, rest: u32) -> vec2u {
  let most = max(rgb.x, max(rgb.y, rgb.z));
  var power = 0;
  if (most > 0.0) { power = clamp(frexp(most).exp, -120, 128); }
  let m = vec3u(clamp(ldexp(ldexp(max(rgb, vec3f(0.0)), vec3i(-power)), vec3i(14)) + 0.5, vec3f(0.0), vec3f(16383.0)));
  return vec2u(m.x | (m.y << 14u) | ((rest & 15u) << 28u), m.z | (u32(power + 160) << 14u) | ((rest >> 4u) << 23u));
}
fn loose(word: vec2u) -> vec3f {
  let m = vec3f(f32(word.x & 16383u), f32((word.x >> 14u) & 16383u), f32(word.y & 16383u));
  return ldexp(ldexp(m, vec3i(-14)), vec3i(i32((word.y >> 14u) & 511u) - 160));
}
fn tight_rest(word: vec2u) -> u32 { return (word.x >> 28u) | ((word.y >> 23u) << 4u); }

// source: IEEE 754 binary32, a one at bit 29 and a nought at bit 30 make a number that no chip takes for none or rounds to nothing, wherever the bits lie among numbers
const SAFE_BIT = 0x20000000u;
const SAFE_REST = 2u | (64u << 4u);
