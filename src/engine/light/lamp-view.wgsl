// Follows on view-struct.wgsl (in the trace things.wgsl) and view.wgsl. Lamps with a view of their own come first in the list of lamps: number i of the one is number i of the other (lamp-view.ts).
const LAMP_FACE = 341.0;
struct LampPlace { layer: i32, uv: vec2f, lo: vec2f, hi: vec2f, depth: f32, texel: f32, unit: f32 }   // unit: share of the layer that one of the picture's tangents takes

fn lamp_axes(v: LampView, q: vec3f) -> vec3f { return vec3f(dot(q, v.x), dot(q, v.y), dot(q, v.z)); }
// Which face of a cube a way goes through, and the way on that face: across, down, along.
fn lamp_face(l: vec3f) -> vec4f {
  let a = abs(l);
  if (a.x >= a.y && a.x >= a.z) { return vec4f(l.y, l.z, a.x, select(1.0, 0.0, l.x > 0.0)); }
  if (a.y >= a.z) { return vec4f(l.z, l.x, a.y, select(3.0, 2.0, l.y > 0.0)); }
  return vec4f(l.x, l.y, a.z, select(5.0, 4.0, l.z > 0.0));
}
// layer < 0: the lamp's picture has nothing to say of this place.
fn lamp_place(v: LampView, l: vec3f) -> LampPlace {
  var o = LampPlace(-1, vec2f(0.0), vec2f(0.0), vec2f(1.0), 0.0, 0.0, 0.0);
  if (v.tan_half > 0.0) {
    if (l.z <= v.near) { return o; }
    let t = l.xy / (l.z * v.tan_half);
    if (max(abs(t.x), abs(t.y)) >= 1.0) { return o; }
    o.uv = 0.5 + 0.5 * t;
    o.depth = v.near / l.z;
    o.texel = 2.0 * v.tan_half * l.z / SUN_TEXELS;
    o.unit = 0.5 / v.tan_half;
  } else {
    let f = lamp_face(l);
    if (f.z <= v.near) { return o; }
    let tile = vec2f(f.w % 3.0, floor(f.w / 3.0)) * LAMP_FACE;
    o.lo = (tile + 0.5) / SUN_TEXELS;
    o.hi = (tile + LAMP_FACE - 0.5) / SUN_TEXELS;
    o.uv = (tile + LAMP_FACE * (0.5 + 0.5 * f.xy / f.z)) / SUN_TEXELS;
    o.depth = v.near / f.z;
    o.texel = 2.0 * f.z / LAMP_FACE;
    o.unit = 0.5 * LAMP_FACE / SUN_TEXELS;
  }
  o.layer = i32(v.layer);
  return o;
}
// Share of lamp i seen from p past the things that stand about. p: m from the eye, n: the surface's normal, both on the view's axes; wide: half the lamp's width, m.
fn lamp_share(i: u32, p: vec3f, n: vec3f, wide: f32) -> f32 {
  if (f32(i) >= sun_view.most.w) { return 1.0; }
  let v = sun_view.lamps[i];
  let far = length(v.at - p);
  let up = abs(dot(n, v.at - p)) / max(far, 1e-6);
  let first = lamp_place(v, lamp_axes(v, p - v.at));
  if (first.layer < 0) { return 1.0; }
  // Off the surface, toward the lamp's side of it, or it would shade itself.
  let off = n * select(-1.0, 1.0, dot(n, v.at - p) > 0.0) * first.texel * (0.9 + 1.6 * sqrt(max(1.0 - up * up, 0.0)));
  let s = lamp_place(v, lamp_axes(v, p + off - v.at));
  if (s.layer < 0) { return 1.0; }
  // How far off is what stands in the way? That and the lamp's width give the width of the blur.
  let along = v.near / s.depth;
  let reach = clamp(wide / v.near * s.unit * 0.5, 2.0 / SUN_TEXELS, 0.03);
  var sum = 0.0;
  var count = 0.0;
  for (var k = 0u; k < 5u; k++) {
    let d = textureLoad(sun_depth, vec2i(clamp(s.uv + reach * sun_spread(k, 5u), s.lo, s.hi) * SUN_TEXELS), s.layer, 0);
    if (d > s.depth) { sum += v.near / d; count += 1.0; }
  }
  var blur = 0.75 / SUN_TEXELS;
  if (count > 0.0) {
    let near = max(sum / count, v.near);
    let soft = wide * (along - near) / (near * along);
    blur = clamp(soft * s.unit, blur, 0.03);
  }
  var share = 0.0;
  for (var k = 0u; k < 8u; k++) { share += textureSampleCompareLevel(sun_depth, sun_near, clamp(s.uv + blur * sun_spread(k, 8u), s.lo, s.hi), s.layer, s.depth); }
  return share / 8.0;
}
// The same of a place in air, water or mist: one look.
fn lamp_share_air(i: u32, p: vec3f) -> f32 {
  if (f32(i) >= sun_view.most.w) { return 1.0; }
  let v = sun_view.lamps[i];
  let s = lamp_place(v, lamp_axes(v, p - v.at));
  if (s.layer < 0) { return 1.0; }
  return textureSampleCompareLevel(sun_depth, sun_near, clamp(s.uv, s.lo, s.hi), s.layer, s.depth);
}
