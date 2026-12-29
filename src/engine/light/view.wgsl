// Follows on view-struct.wgsl.
// The sun view: what stands between a place and the strongest source, seen from that source (view.ts). Whoever takes this in declares
//   var<uniform> sun_view: SunView;  var sun_depth: texture_depth_2d_array;  var sun_near: sampler_comparison;
// and multiplies DIRECT light by view_share, never the sky's. Without things near all of it is 1.

const SUN_TEXELS = 1024.0;
const SUN_SEARCH = 6u;
const SUN_READS = 10u;

// Do the things of this layer stand there as bodies? Until then the ground's surface carries them. `face`: of the cube; uv: on it, -1 to 1.
fn carried_there(layer: u32, face: u32, uv: vec2f) -> bool {
  let w = sun_view.carried[layer].window;
  if (w.x != face + 1u) { return false; }
  let cell = vec2i(floor((uv * 0.5 + 0.5) * f32(w.y))) - vec2i(w.zw);
  if (any(cell < vec2i(0)) || any(cell > vec2i(31))) { return false; }
  let row = sun_view.carried[layer].rows[u32(cell.y) / 4u];
  return ((row[u32(cell.y) % 4u] >> u32(cell.x)) & 1u) == 1u;
}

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
    for (var i = 0u; i < SUN_READS; i++) { share += textureSampleCompareLevel(sun_depth, sun_near, place + blur * sun_spread(i, SUN_READS), i32(k), depth); }
    share /= f32(SUN_READS);
    // Out at the far edge of the last square shadows fade out.
    return select(share, mix(share, 1.0, smoothstep(0.85, 0.97, edge)), k == 2u);
  }
  return 1.0;
}
