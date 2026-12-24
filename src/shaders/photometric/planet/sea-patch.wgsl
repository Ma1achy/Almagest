// How each patch of each tile lies: turned to the wind at its corner, shifted, perhaps mirrored. One table read later replaces all this.
// #import ./sea-common.wgsl
@group(1) @binding(0) var o_patch: texture_storage_2d_array<rgba16float, write>;
var<private> rs: i32;
fn rnd() -> f32 { rs = rs * 0x2c9277b5 + 0x3c6ef35f; var h = bitcast<u32>(rs); h = (h ^ (h >> 16u)) * 0x7feb352du; h = (h ^ (h >> 15u)) * 0x4cf5ad43u; return f32((h ^ (h >> 16u)) >> 8u) / 16777216.0; }
@compute @workgroup_size(8, 8) fn patches(@builtin(global_invocation_id) id: vec3u) {
  let b = W.band[id.z]; let c = vec2i(id.xy) - 128; let h = mixbits(c.x, c.y, b.seed, 5u); rs = bitcast<i32>(h); let at = vec2f((f32(c.x) + 0.5 * f32(c.y)) * b.S, f32(c.y) * b.S * 0.8660254); let u1 = rnd(); let u2 = rnd(); let n = sqrt(-2.0 * log(max(1.0 - u1, 1e-7))) * cos(2.0 * PI * u2);
  var a = b.swell; if (a < -50.0) { let w = wind_at(at); a = atan2(w.dir.y, w.dir.x) + 0.10 * n; } else { a += 0.05 * n; } let mirror = rnd() < 0.5; let ox = rnd(); let oy = rnd();
  textureStore(o_patch, id.xy, id.z, vec4f(cos(a), sin(a), ox, oy + select(0.0, 2.0, mirror)));
}
