// Depth of cloud between a place and the first sun, from the light volumes of the cloud passes (kinds/planet/shaders/cloud-light.wgsl), at 0.55 um.
@group(2) @binding(6) var t_cloud_sun: texture_3d<f32>;
struct SunPage { e: vec4f, n: vec4f, c: vec4f }   // axes on the view's; w: half the page's width, km; its layer; -
@group(2) @binding(7) var<uniform> sun_pages: array<SunPage, 5>;   // the last: x pages, y side, z slices, w cloud top, km
fn cloud_depth(p: vec3f) -> f32 {
  let cfg = sun_pages[4].e;
  let r = length(p);
  let q0 = p / r;
  let h = max(r - lands_radius(), 0.0);
  if (h >= cfg.w) { return 0.0; }
  let z = pow(clamp(h / cfg.w, 0.0, 1.0), 0.625) * (cfg.z - 1.0);
  var got = 0.0;
  var w = 0.0;
  for (var i = 0u; i < u32(cfg.x); i++) {
    let g = sun_pages[i];
    if (dot(g.c.xyz, q0) <= 0.0) { continue; }
    let q = vec2f(dot(g.e.xyz, q0), dot(g.n.xyz, q0)) * lands_radius() / g.e.w;
    let inner = 1.0 - max(abs(q.x), abs(q.y));
    if (inner <= 0.01) { continue; }
    let uv = clamp(0.5 + 0.5 * q, vec2f(0.5 / cfg.y), vec2f(1.0 - 0.5 / cfg.y));
    let v = textureSampleLevel(t_cloud_sun, smooth_wrap, vec3f(uv, (f32(i) * cfg.z + z + 0.5) / (cfg.z * 4.0)), 0.0).x;
    if (w > 0.0) { got = mix(v, got, w); break; }
    got = v;
    w = smoothstep(0.0, 0.12, inner);
    if (inner > 0.12) { break; }
  }
  return exp2(got * 9.0) - 1.0;
}
fn lands_radius() -> f32 { return living.wind.x; }
