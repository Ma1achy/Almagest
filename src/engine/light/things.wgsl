// The sun view (view.wgsl) in the trace of the spheres (src/photometric/body/thingsun.ts): what things hide of the strongest sun from ground, water, mist and air near the eye.
// The trace has no uniform buffer to spare, so what the view says about itself lies in a layer of the shared tables and is read once a ray.
struct LampView { at: vec3f, near: f32, x: vec3f, tan_half: f32, y: vec3f, layer: f32, z: vec3f, pad: f32 }   // lamp-view.ts
struct SunView {
  x: vec3f, src: u32, y: vec3f, wide: f32, z: vec3f, deep: f32,   // as in view-struct.wgsl, without what the ground carries
  squares: array<vec4f, 3>, most: vec4f, moon: vec4f, lamps: array<LampView, 4>,
}
@group(0) @binding(32) var sun_depth: texture_depth_2d_array;
@group(0) @binding(33) var sun_near: sampler_comparison;
var<private> sun_view: SunView;
// Farther off than this no square reaches, m.
const THING_SUN_FAR = 1448.0;
const THING_SUN_LOOKS = 8u;
var<private> thing_sun_grain: f32;
// The place that a living world asks for the light at, m from the eye, exact along the ray; w: 1 where it is one on the ray.
var<private> thing_sun_here: vec4f;
// Each sun's light in a body of mist with nothing in the way.
var<private> thing_sun_beams: array<vec3f, 4>;

fn thing_sun_read(id: vec2u) {
  let a = table_texel(view.things, 0u); let b = table_texel(view.things, 1u); let c = table_texel(view.things, 2u);
  sun_view.x = a.xyz; sun_view.src = select(0xffffffffu, u32(max(a.w, 0.0)), a.w >= 0.0);
  sun_view.y = b.xyz; sun_view.wide = b.w;
  sun_view.z = c.xyz; sun_view.deep = c.w;
  for (var k = 0u; k < 3u; k++) { sun_view.squares[k] = table_texel(view.things, 3u + k); }
  sun_view.most = table_texel(view.things, 6u); sun_view.moon = table_texel(view.things, 7u);
  for (var k = 0u; k < min(u32(sun_view.most.w), 4u); k++) {
    let o = 8u + 4u * k; let e = table_texel(view.things, o); let f = table_texel(view.things, o + 1u); let g = table_texel(view.things, o + 2u); let h = table_texel(view.things, o + 3u);
    sun_view.lamps[k] = LampView(e.xyz, e.w, f.xyz, f.w, g.xyz, g.w, h.xyz, h.w);
  }
  thing_sun_grain = fract(52.9829189 * fract(0.06711056 * f32(id.x) + 0.00583715 * f32(id.y)));
}
// Does the strongest sun reach a place in the air? One look in the finest square that holds it. p: m from the eye, on the view's axes.
fn thing_sun_air(p: vec3f) -> f32 {
  let way = vec3f(dot(p, sun_view.x), dot(p, sun_view.y), dot(p, sun_view.z));
  var k = 0u;
  var at = vec3f(0.0);
  var edge = 1.0;
  loop {
    at = way - sun_view.squares[k].xyz;
    edge = max(abs(at.x), abs(at.y)) / sun_view.squares[k].w;
    if (edge < 0.97 || k == 2u) { break; }
    k++;
  }
  let depth = 0.5 + 0.5 * at.z / sun_view.deep;
  if (edge >= 0.97 || depth <= 0.0 || depth >= 1.0) { return 1.0; }
  let share = textureSampleCompareLevel(sun_depth, sun_near, 0.5 + 0.5 * at.xy / sun_view.squares[k].w, i32(k), depth);
  return select(share, mix(share, 1.0, smoothstep(0.85, 0.97, edge)), k == 2u);
}
// Its mean share along a piece of a ray, for the air there: from `a` to `b`, m, on a ray that begins at `from_`.
fn thing_sun_along(src: u32, from_: vec3f, d: vec3f, a: f32, b: f32) -> f32 {
  if (src != sun_view.src || b <= a) { return 1.0; }
  let last = min(b, dot(-from_, d) + THING_SUN_FAR);
  if (last <= a) { return 1.0; }
  var sum = 0.0;
  for (var i = 0u; i < THING_SUN_LOOKS; i++) { sum += thing_sun_air(from_ + d * mix(a, last, (f32(i) + thing_sun_grain) / f32(THING_SUN_LOOKS))); }
  return 1.0 - (1.0 - sum / f32(THING_SUN_LOOKS)) * (last - a) / (b - a);
}
