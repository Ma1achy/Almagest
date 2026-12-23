// Ground, cloud and air put together over whatever lies behind: light in 16 cd/m2, and the share of the background that passes.
// #import ./common.wgsl
// #import ./air-common.wgsl
// #import ./air-read.wgsl
// #import ./cloud-common.wgsl
// #import ./ground-far.wgsl
@group(2) @binding(0) var t_full: texture_2d<f32>;
@group(2) @binding(1) var t_place: texture_2d<u32>;
@group(2) @binding(2) var o_light: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn compose(@builtin(global_invocation_id) id: vec3u) {
  if (any(vec2f(id.xy) >= P.size.xy)) { return; } let d = ray_dir(vec2f(id.xy) + 0.5 + P.jitter.xy); let o = P.eye.xyz; let w = way(o, d); if (w.t1 <= w.t0) { textureStore(o_light, id.xy, vec4f(0.0, 0.0, 0.0, 1.0)); return; }
  let a = air_ray(o, d, w); let all_ = air_to(a, w.t1); let c = textureLoad(t_full, id.xy, 0); var l = all_.light; var back = all_.through.g;
  var g = vec3f(0.0); if (w.ground) { g = ground_light(o + d * w.t1, d, max(w.t1 * P.up.w, 0.004)); back = 0.0; }
  if (c.a < 0.9999) { let f = air_to(a, mix(w.t0, w.t1, unpack2x16float(textureLoad(t_place, id.xy, 0).x).x)); l = f.light + f.through * c.rgb + c.a * (l - f.light); }
  textureStore(o_light, id.xy, vec4f(min(l + c.a * all_.through * g, vec3f(6e4)), back * c.a));
}
