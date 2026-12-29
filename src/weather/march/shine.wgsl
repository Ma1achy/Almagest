// The light of clouds by the grid of cloud/sky-light, read along the eye's ray: `Lit::cloud` of core/src/light/look.rs with its method `Grid`, step by step. Follows field.wgsl with its towers. The core solves the grid
// (core/src/shine.rs) and hands it out for one unit of star outside the air in each of four bands. Places: arcs east and north of the grid's middle and height, km.
struct Cells { n: vec4f, k: vec4f }          // cells each way, their width; their height, low corner east and north, places along the star's way
struct Shine {
  c: vec4f, e: vec4f, n: vec4f,              // axes of the grid's middle in this frame, up first; w: the frame's origin along each
  star: vec4f,                               // the way to it on those axes; w: first row of the wide grid's clear air
  cells: array<Cells, 2>,                    // the fine grid, the wide one
  kind: array<vec4f, 6>,                     // drops, then ice: what is kept of light in a turn, the share of its peak, the mean cosine
}
@group(0) @binding(21) var<uniform> shine: Shine;
@group(0) @binding(22) var t_shine_a: texture_3d<f32>;       // five blocks one over the other: mean light and its flow, each times what the cell scatters, then that alone
@group(0) @binding(23) var t_shine_b: texture_3d<f32>;
@group(0) @binding(24) var t_deep_a: texture_3d<f32>;        // depth toward the star by half cells: drops, ice
@group(0) @binding(25) var t_deep_b: texture_3d<f32>;
@group(0) @binding(26) var t_clear: texture_2d<f32>;         // the clear air's own light: mean and flow by height
@group(0) @binding(27) var t_turns: texture_2d<f32>;         // how light from a depth turns: 256 angles; drops true, drops scaled, ice true, ice scaled, 24 depths each
@group(0) @binding(28) var s_shine: sampler;
fn shine_tap(l: u32, at: vec3f) -> vec4f { if (l == 0u) { return textureSampleLevel(t_shine_a, s_shine, at, 0.0); } return textureSampleLevel(t_shine_b, s_shine, at, 0.0); }
fn deep_tap(l: u32, at: vec3f) -> vec2f { if (l == 0u) { return textureSampleLevel(t_deep_a, s_shine, at, 0.0).xy; } return textureSampleLevel(t_deep_b, s_shine, at, 0.0).xy; }
fn clear_row(col: i32, row_: i32) -> vec4f { return textureLoad(t_clear, vec2i(col, row_), 0); }
fn turns_tap(at: vec2f) -> vec4f { return textureSampleLevel(t_turns, s_shine, at, 0.0); }
struct Mom { m: array<vec4f, 4> }
fn shine_arc(spot_: vec3f) -> vec3f {
  let q = vec3f(dot(shine.e.xyz, spot_) + shine.e.w, dot(shine.n.xyz, spot_) + shine.n.w, dot(shine.c.xyz, spot_) + shine.c.w); let l = length(q.xy);
  return vec3f(q.xy * select(atan2(l, q.z) / max(l, 1e-9), 1.0 / length(q), l < 1e-5) * sky.r, height_of(spot_));
}
// Place in a grid, in cells; and how far from its edge, 0 at the edge, 1 three cells in.
fn shine_cell(l: u32, q: vec3f) -> vec3f { let g = shine.cells[l]; return vec3f((q.xy - g.k.yz) / g.n.w, q.z / g.k.x); }
fn shine_in(l: u32, q: vec3f) -> f32 { let u = shine_cell(l, q); let n = shine.cells[l].n.xyz; return clamp(min(min(min(u.x, n.x - u.x), min(u.y, n.y - u.y)), n.z - u.z) / 3.0, 0.0, 1.0); }
fn shine_clear(l: u32, q: vec3f) -> Mom {
  let g = shine.cells[l]; let half_ = 0.5 * g.n.w * g.n.x; let way_ = length(shine.star.xy); let x = dot(q.xy - g.k.yz - half_, shine.star.xy) / max(way_, 1e-3);
  let u = clamp(floor((x / half_ * 0.5 + 0.5) * (g.k.w - 1.0) + 0.5), 0.0, g.k.w - 1.0); let y = clamp(q.z / g.k.x - 0.5, 0.0, g.n.z - 1.001); let f = fract(y);
  let r = i32(u * g.n.z + floor(y) + select(0.0, shine.star.w, l == 1u)); var o: Mom; for (var z = 0; z < 4; z++) { o.m[z] = mix(clear_row(z, r), clear_row(z, r + 1), f); } return o;
}
// Light at a place in cloud. Cells count by how much they scatter, or a point just inside a thick cloud would borrow the dimmer light of the empty cell outside; through quadratic splines, in eight filtered reads.
fn shine_read(l: u32, q: vec3f) -> Mom {
  let u = shine_cell(l, q); let n = shine.cells[l].n.xyz; let size = vec3f(n.xy, 5.0 * n.z); var s: array<vec4f, 5>;
  if (all(u >= vec3f(1.0)) && all(u < n - vec3f(1.0))) {
    let i = floor(u); let t = u - i - 0.5; let w1 = 0.75 - t * t; let w2 = 0.5 * (0.5 + t) * (0.5 + t); let near_ = 1.0 - w2; let a = i - 0.5 + w1 / near_; let b = i + 1.5;
    for (var k = 0u; k < 8u; k++) {
      let far_ = vec3f(f32(k & 1u), f32((k >> 1u) & 1u), f32(k >> 2u)); let g = mix(near_, w2, far_); let at = mix(a, b, far_); let w = g.x * g.y * g.z;
      for (var z = 0u; z < 5u; z++) { s[z] += w * shine_tap(l, (at + vec3f(0.0, 0.0, f32(z) * n.z)) / size); }
    }
  } else { let at = clamp(u, vec3f(0.5), n - 0.5); for (var z = 0u; z < 5u; z++) { s[z] = shine_tap(l, (at + vec3f(0.0, 0.0, f32(z) * n.z)) / size); } }
  if (s[4].x < 1e-9) { return shine_clear(l, q); }
  var o: Mom; for (var z = 0u; z < 4u; z++) { o.m[z] = s[z] / s[4].x; } return o;
}
// The finest grid about a place; near its edge it passes into the wide one, and that into clear air.
fn shine_field(q: vec3f) -> Mom {
  let ka = shine_in(0u, q); let kb = shine_in(1u, q); if (ka <= 0.0 && kb <= 0.0) { return shine_clear(1u, q); }
  if (ka <= 0.0) { let a = shine_read(1u, q); if (kb >= 1.0) { return a; } let c = shine_clear(1u, q); var o: Mom; for (var z = 0; z < 4; z++) { o.m[z] = mix(c.m[z], a.m[z], kb); } return o; }
  var a = shine_read(0u, q); if (ka >= 1.0) { return a; }
  let c = shine_clear(0u, q); var b = c; if (kb > 0.0) { let d = shine_clear(1u, q); b = shine_read(1u, q); for (var z = 0; z < 4; z++) { b.m[z] += c.m[z] - d.m[z]; } }
  for (var z = 0; z < 4; z++) { a.m[z] = mix(b.m[z], a.m[z], ka); } return a;
}
// Depth toward the star, drops and ice; outside both grids none.
fn shine_deep(q: vec3f) -> vec2f {
  for (var l = 0u; l < 2u; l++) { if (shine_in(l, q) <= 0.0) { continue; } let n = 2.0 * shine.cells[l].n.xyz; return deep_tap(l, clamp(2.0 * shine_cell(l, q), vec3f(0.5), n - 0.5) / n); }
  return vec2f(0.0);
}
// The three fine lights of flat crystals (`plates`): the dogs beside a low star, and the bow above it. By the way to the eye's point and to the star on the grid's axes.
fn shine_plates(d: vec3f, s: vec3f) -> vec4f {
  let c = dot(d, s); if (c < 0.55 || c > 0.94 || s.z <= 0.0) { return vec4f(0.0); }
  let ch = sqrt(max(1.0 - s.z * s.z, 1e-6)); let dz = asin(d.z) - asin(s.z); let l = max(length(d.xy), 1e-6); let da = acos(clamp(dot(d.xy, s.xy) / (l * ch), -1.0, 1.0)); let ice = vec4f(1.3175, 1.3143, 1.3104, 1.3078); var o = vec4f(0.0);
  for (var b = 0u; b < 4u; b++) {
    let n = ice[b]; let m = 0.5 * sqrt(n * n - s.z * s.z) / ch;
    if (m < 1.0 && abs(dz) < 0.06) { let x = da - (2.0 * asin(m) - PI / 3.0); let along = select(exp(-x / 0.030), exp(-(x / 0.007) * (x / 0.007)), x < 0.0); o[b] += 0.0025 * 4.0 * PI * along * exp(-(dz / 0.022) * (dz / 0.022)) / (2.0 * 0.037 * 0.039 * ch); }
    let u = n * n - ch * ch; if (u < 1.0) { let x = asin(d.z) - asin(sqrt(u)); o[b] += 0.004 * 4.0 * PI * exp(-(x / 0.006) * (x / 0.006)) * sm(1.5, 0.6, da) / (0.0106 * 2.0); }
  }
  return o;
}
// `Phase::seen`: light that comes from `deep` toward the star, turned by the angle whose cosine is c.
fn shine_turn(which: f32, c: f32, deep: f32, keeps: f32) -> vec4f {
  let x = sqrt(acos(clamp(c, -1.0, 1.0)) / PI) * 255.0; let y = log2(1.0 + max(deep, 0.0) / 0.3) / 8.0 * 23.0; let last = 0.3 * 255.0;
  return turns_tap(vec2f((x + 0.5) / 256.0, (which * 24.0 + min(y, 23.0) + 0.5) / 96.0)) * select(1.0, exp(-(deep - last) * keeps), y >= 23.0);
}
struct Sent { once_a: vec4f, once_b: vec4f, many_a: vec4f, many_b: vec4f }   // turned once toward the eye, for one unit of beam there, and what has wandered: through the true cloud, and through the scaled one; per km
// m: drops and ice there, 1/km; t: their depth toward the star; plain: how much the true cloud counts.
fn shine_sent(q: vec3f, d: vec3f, m: vec2f, t: f32, plain: f32) -> Sent {
  let c = dot(d, shine.star.xyz); let f = shine_field(q); var o: Sent;
  for (var z = 0u; z < 2u; z++) {
    if (m[z] <= 0.0) { continue; } let omega = shine.kind[3u * z]; let peak = shine.kind[3u * z + 1u]; let g = shine.kind[3u * z + 2u]; var flat_ = vec4f(0.0); if (z == 1u && t < 12.0) { flat_ = shine_plates(d, shine.star.xyz) * exp(-t); }
    let s = m[z] * omega; let flow = -(f.m[1] * d.x + f.m[2] * d.y + f.m[3] * d.z); let keeps = 1.0 - peak.y;
    if (plain > 0.0) { o.once_a += plain * s * (0.25 / PI) * (shine_turn(2.0 * f32(z), c, t, keeps) + flat_); o.many_a += plain * s * max(f.m[0] + 3.0 * g * flow, vec4f(0.0)); }
    if (plain < 1.0) { o.once_b += (1.0 - plain) * s * (0.25 / PI) * (shine_turn(2.0 * f32(z) + 1.0, c, t, keeps) + flat_); o.many_b += (1.0 - plain) * s * max((1.0 - peak) * f.m[0] + 3.0 * (g - peak) * flow, vec4f(0.0)); }
  }
  return o;
}
// From the grid's four bands, 429, 473, 561 and 627 nm, to the march's ten, 390 to 700 nm: straight lines between, and on beyond the ends, there no further than half and twice the last.
fn shine_ten(v: vec4f) -> Bands {
  let low = v.x + vec2f(-0.886, -0.104) * (v.y - v.x); let high = v.w + vec3f(0.062, 0.585, 1.106) * (v.w - v.z);
  return Bands(vec4f(clamp(low, vec2f(0.5 * v.x), vec2f(2.0 * v.x)), mix(v.x, v.y, 0.680), mix(v.y, v.z, 0.231)), vec4f(mix(v.y, v.z, 0.623), mix(v.z, v.w, 0.018), mix(v.z, v.w, 0.541), clamp(high.x, 0.5 * v.w, 2.0 * v.w)), clamp(high.yz, vec2f(0.5 * v.w), vec2f(2.0 * v.w)));
}
// Depth toward the star at a place in cloud (`toward`): three short steps through the true shapes, then what is stored. here: extinction there.
fn shine_toward(p: vec3f, foot: f32, jit: f32, here: f32) -> f32 {
  let q = shine_arc(p); let l = select(1u, 0u, shine_in(0u, q) > 0.0); let g = shine.cells[l]; let reach = 1.7 * min(g.n.w, g.k.x / max(abs(shine.star.z), 0.05)); if (here * reach < 0.12) { let a = shine_deep(q); return a.x + a.y; }
  var W3 = array<f32, 3>(0.08, 0.22, 0.40); var s = 0.0; var t = 0.0;
  for (var i = 0u; i < 3u; i++) { let d = reach * W3[i]; let a = cloud_at(p + way.star.xyz * (t + d * fract(jit + f32(i) * 0.618)), max(foot, 0.35 * d)); s += (a.drops + a.ice) * d; t += d; }
  let far = shine_deep(shine_arc(p + way.star.xyz * t)); return s + far.x + far.y;
}
// What the clouds of the grid leave of the beam at a place in the air (`air` of look.rs): their shadow lies in it.
fn shine_open(q: vec3f) -> f32 { let k = max(shine_in(0u, q), shine_in(1u, q)); if (k <= 0.0) { return 1.0; } let t = shine_deep(q); return 1.0 - k * (1.0 - exp(-t.x * (1.0 - shine.kind[1].y) - t.y * (1.0 - shine.kind[4].y))); }
// How far the air may be taken as even among them.
fn shine_stride(p: vec3f, t: f32) -> f32 { let q = shine_arc(p); if (shine_in(0u, q) > 0.0) { return 2.0 * shine.cells[0].n.w + 0.02 * t; } if (shine_in(1u, q) > 0.0) { return 2.0 * shine.cells[1].n.w + 0.02 * t; } return 1e9; }
fn mean_left(t: f32) -> f32 { if (t < 0.01) { return 1.0 - 0.5 * t + t * t / 6.0; } return (1.0 - exp(-t)) / t; }
