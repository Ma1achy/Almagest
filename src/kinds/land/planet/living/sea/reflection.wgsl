// #import ../../../../../engine/render/waters/mirror.wgsl
// source: cloud/ocean-2 render.rs (water)
const DOME_SIDE = 256.0;
fn dome_texel(x: i32, y: i32, level: i32) -> vec4f {
  let side = 256 >> u32(level); let wide = 4 * side; let i = ((x % wide) + wide) % wide; return textureLoad(t_waves, vec2i(i % side, clamp(y, 0, side - 1)), 3 * i32(W.num.x) + i / side, level);
}
fn dome_at(d: vec3f, wide: f32) -> vec4f {
  let q = vec3f(dot(d, living.over[0].xyz), dot(d, living.over[1].xyz), dot(d, living.over[2].xyz)); let flat_ = length(q.xy); let v = sqrt(atan2(max(q.z, 0.0), flat_) / (0.5 * PI_L)); let a = fract(atan2(q.y, q.x) / (2.0 * PI_L) + 1.0);
  let texel = max(2.0 * PI_L * flat_ / (4.0 * DOME_SIDE), PI_L * max(v, 0.05) / DOME_SIDE); let lod = min(log2(max(wide / texel, 1.0)), 4.999); let low = i32(lod); var o = vec4f(0.0);
  for (var z = 0; z < 2; z++) {
    let k = select(1.0 - fract(lod), fract(lod), z == 1); if (k <= 0.0) { continue; } let side = DOME_SIDE / f32(1u << u32(low + z)); let p = vec2f(a * 4.0 * side - 0.5, clamp(v * side - 0.5, 0.0, side - 1.001)); let i = vec2i(floor(p)); let f = p - floor(p);
    o += k * mix(mix(dome_texel(i.x, i.y, low + z), dome_texel(i.x + 1, i.y, low + z), f.x), mix(dome_texel(i.x, i.y + 1, low + z), dome_texel(i.x + 1, i.y + 1, low + z), f.x), f.y);
  }
  return o;
}
fn sky_toward(d: vec3f, wide: f32) -> vec3f { return dome_at(d, wide).rgb; }
