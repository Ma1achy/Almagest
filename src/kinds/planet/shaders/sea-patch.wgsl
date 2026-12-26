// How each patch of each tile lies: turned to the wind at its corner, shifted, perhaps mirrored. One table read later replaces all this.
// #import ./sea-common.wgsl
@group(1) @binding(0) var o_patch: texture_storage_2d_array<rgba16float, write>;
@group(1) @binding(1) var<storage, read> lie: array<vec4f>;   // drawn by the old makers (makers/sea/core/src/door.rs `patches`): turn beside the wind or the swell, shift, 1: mirrored
@compute @workgroup_size(8, 8) fn patches(@builtin(global_invocation_id) id: vec3u) {
  let b = W.band[id.z]; let c = vec2i(id.xy) - 128; let at = vec2f((f32(c.x) + 0.5 * f32(c.y)) * b.S, f32(c.y) * b.S * 0.8660254); let v = lie[(id.z * 256u + id.y) * 256u + id.x];
  var a = b.swell; if (a < -50.0) { let w = wind_at(at); a = atan2(w.dir.y, w.dir.x); } a += v.x;
  textureStore(o_patch, id.xy, id.z, vec4f(cos(a), sin(a), v.y, v.z + 2.0 * v.w));
}
