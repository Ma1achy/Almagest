// Ground, cloud and air put together over whatever lies behind: light in 16 cd/m2, and the share of the background that passes.
// #import ./common.wgsl
// #import ./air-common.wgsl
// #import ./air-read.wgsl
// #import ./cloud-common.wgsl
// #import ./ground-far.wgsl
@group(2) @binding(0) var t_full: texture_2d<f32>;
@group(2) @binding(1) var t_place: texture_2d<u32>;
@group(2) @binding(2) var o_light: texture_storage_2d<rgba16float, write>;
@group(2) @binding(3) var t_solid: texture_2d<f32>;     // distance to solid ground; 0 where none
@group(2) @binding(4) var t_ground: texture_2d<f32>;
@group(2) @binding(5) var t_colour: texture_2d<f32>;
override SOLID: bool = false;
@compute @workgroup_size(8, 8) fn compose(@builtin(global_invocation_id) id: vec3u) {
  if (any(vec2f(id.xy) >= P.size.xy)) { return; } let d = ray_dir(vec2f(id.xy) + 0.5 + P.sub.xy); let o = P.eye.xyz; var w = way(o, d); if (w.t1 <= w.t0) { textureStore(o_light, id.xy, vec4f(0.0, 0.0, 0.0, 1.0)); return; }
  let a = air_ray(o, d, w); var stop = w.t1; if (SOLID) { let s = textureLoad(t_solid, id.xy, 0).x; if (s > 0.0) { stop = min(s, w.t1); w.ground = true; } else { w.ground = false; } } let all_ = air_to(a, stop); let c = textureLoad(t_full, id.xy, 0); var l = all_.light; var back = all_.through.g;
  var g = vec3f(0.0); if (w.ground) { let q = o + d * stop; let foot = max(stop * P.up.w, 0.004); if (SOLID) { g = solid_light(q, d, textureLoad(t_ground, id.xy, 0), textureLoad(t_colour, id.xy, 0), foot); } else { g = ground_light(q, d, foot); } back = 0.0; }
  if (c.a < 0.9999) { let f = air_to(a, place_of(textureLoad(t_place, id.xy, 0).x)); l = f.light + f.through * c.rgb + c.a * (l - f.light); }
  textureStore(o_light, id.xy, vec4f(min(l + c.a * all_.through * g, vec3f(6e4)), back * c.a));
}
