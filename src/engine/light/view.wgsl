// Follows on view-struct.wgsl.
// The sun view: what stands between a place and the strongest source, seen from that source (view.ts). Whoever takes this in declares
//   var<uniform> sun_view: SunView (the spheres' trace: a private one, things.wgsl);  var sun_depth: texture_depth_2d_array;  var sun_near: sampler_comparison;
// and multiplies DIRECT light by view_share, never the sky's. Without things near all of it is 1.

const SUN_TEXELS = 1024.0;
const SUN_SEARCH = 6u;
const SUN_READS = 10u;

// Points spread evenly over a disc of radius 1.
fn sun_spread(i: u32, n: u32) -> vec2f { let a = 2.39996323 * f32(i) + 0.6; return sqrt((f32(i) + 0.5) / f32(n)) * vec2f(cos(a), sin(a)); }

// Share of source `src` seen from p past the things that stand about. p: m from the eye, n: the surface's normal, both on the view's axes.
fn view_share(p: vec3f, n: vec3f, src: u32) -> f32 {
  if (src != sun_view.src) { return 1.0; }
  let up = dot(n, sun_view.z);
  if (up <= 0.0) { return 1.0; }   // turned away: it gets no light anyway
  var widest = -1.0;
  for (var k = 0u; k < 3u; k++) {
    let square = sun_view.squares[k];
    let texel = 2.0 * square.w / SUN_TEXELS;
    // Off the surface, or it would shade itself: more where the light comes in low.
    let q = p + n * texel * (0.7 + 1.5 * sqrt(max(1.0 - up * up, 0.0)));
    let at = vec3f(dot(q, sun_view.x), dot(q, sun_view.y), dot(q, sun_view.z)) - square.xyz;
    let place = 0.5 + 0.5 * at.xy / square.w;
    let depth = 0.5 + 0.5 * at.z / sun_view.deep;
    let edge = max(abs(at.x), abs(at.y)) / square.w;
    if (edge >= 0.97 || depth <= 0.0 || depth >= 1.0) { continue; }
    // How far off is what stands in the way? That and the source's width give the width of the blur.
    if (widest < 0.0) {
      let reach = min(max(sun_view.wide * sun_view.most.x, 2.0 * texel), 0.1 * square.w) / (2.0 * square.w);
      var sum = 0.0;
      var count = 0.0;
      for (var i = 0u; i < SUN_SEARCH; i++) {
        let t = vec2i(clamp((place + reach * sun_spread(i, SUN_SEARCH)) * SUN_TEXELS, vec2f(0.0), vec2f(SUN_TEXELS - 1.0)));
        let d = textureLoad(sun_depth, t, i32(k), 0);
        if (d > depth) { sum += d - depth; count += 1.0; }
      }
      if (count == 0.0) { return 1.0; }
      widest = sun_view.wide * 2.0 * sun_view.deep * sum / count;
    }
    // A blur wider than this has too few reads in this square: the next one is coarser.
    if (widest > 8.0 * texel && k < 2u) { continue; }
    let blur = max(widest, 0.75 * texel) / (2.0 * square.w);
    var share = 0.0;
    // With a moon before it only what is left of the source shines: every gap between leaves then throws its shape on the ground.
    let looks = select(SUN_READS, u32(sun_view.moon.w), sun_view.moon.z > 0.0);
    var left = 0.0;
    for (var i = 0u; i < looks; i++) {
      let s = sun_spread(i, looks);
      if (distance(s, sun_view.moon.xy) < sun_view.moon.z) { continue; }
      share += textureSampleCompareLevel(sun_depth, sun_near, place + blur * s, i32(k), depth);
      left += 1.0;
    }
    share = select(1.0, share / max(left, 1.0), left > 0.0);
    // Out at the far edge of the last square shadows fade out.
    return select(share, mix(share, 1.0, smoothstep(0.85, 0.97, edge)), k == 2u);
  }
  return 1.0;
}
// Does the strongest sun reach a place that is no surface of a thing: in the air, on the ground? One look in the finest square that holds it. p: m from the eye, on the view's axes.
fn view_open(p: vec3f) -> f32 {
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
