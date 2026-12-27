// The layer that all marches of young discs write (kinds/young-disc/layer.ts): the mean of the passes so far.
@group(0) @binding(6) var out_seen: texture_storage_2d<rgba32uint, write>;   // root of the light over its unit and share let through as half floats: with the root, twenty decades of light, then distance, au
@group(0) @binding(7) var last_seen: texture_2d<u32>;
fn keep(texel: vec2u, done: u32, light: vec3f, clear: vec3f, dist: f32) {
  var l = light; var c = clear; var far = dist;
  if (done > 0u) {
    let v = textureLoad(last_seen, vec2i(texel), 0); let n = f32(done);
    let a = unpack2x16float(v.x); let b = unpack2x16float(v.y); let e = unpack2x16float(v.z); let was = bitcast<f32>(v.w);
    let was_l = vec3f(a, b.x); l = (l + n * was_l * was_l) / (n + 1.0); c = (c + n * vec3f(b.y, e)) / (n + 1.0);
    if (was > 0.0) { far = select(was, min(was, dist), dist > 0.0); }
  }
  l = min(sqrt(max(l, vec3f(0.0))), vec3f(65000.0));
  textureStore(out_seen, texel, vec4u(pack2x16float(l.xy), pack2x16float(vec2f(l.z, c.x)), pack2x16float(c.yz), bitcast<u32>(far)));
}
