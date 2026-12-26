// One cone for a tile of 8 x 8 pixels: how far every ray of the tile may go before ground can be near. The full-size rays start there.
// #import ./common.wgsl
// #import ./solid-common.wgsl
@group(2) @binding(0) var o_start: texture_storage_2d<r32float, write>;
@compute @workgroup_size(8, 8) fn start(@builtin(global_invocation_id) id: vec3u) {
  let c = (vec2f(id.xy) + 0.5) * 8.0; if (any(c - 4.0 >= P.size.xy)) { return; } let d = to_body(ray_dir(c)); let o = to_body(P.eye.xyz); let r = 5.7 * P.up.w; let R = S.n.w;
  let e = span_to(o, d, S.shell.x); let wide = span_to(o, d, S.shell.x + r * length(o - d) * 0.0); var t = max(e.x, 0.0) * 0.999; if (e.x > e.y || e.y <= 0.0) { // the middle may miss while a corner meets: let the rays decide
    textureStore(o_start, id.xy, vec4f(0.0)); return; }
  for (var i = 0; i < 40; i++) { let q = o + d * t; let z = high_b(q); let D = turn(q, z); let f = r * t; let c2 = z - ground_at(D, f); if (c2 < 2.6 * f || t > e.y) { break; } t += max((c2 - 2.0 * f) * 0.6, 0.3 * f); }
  textureStore(o_start, id.xy, vec4f(t, 0.0, 0.0, 0.0));
}
