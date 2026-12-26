// Cloud as three layers a column (low, deep or frontal, ice), read from pages, with solid billows near the eye.
@group(1) @binding(0) var t_heights: texture_2d_array<f32>;  // low base, top, deep base, top, km
@group(1) @binding(1) var t_ext: texture_2d_array<f32>;      // extinction low, deep, ice, 1/km; rain
@group(1) @binding(2) var t_kind: texture_2d_array<f32>;     // heaped deep, heaped low, ice base, ice top (of 20.48 km), 8 bits
@group(1) @binding(3) var t_span: texture_2d_array<f32>;     // lowest base, highest top around a block of 16: water, then ice
@group(1) @binding(4) var t_block: texture_3d<f32>;          // billows and a smooth vector, repeating
@group(1) @binding(5) var t_shade: texture_3d<f32>;          // depth toward the star and onward, log
var<private> reads: u32;   // texture reads, for the counts
struct Column { b: vec3f, t: vec3f, k: vec3f, heap: vec2f, tx: f32, page: i32 }
const NOWHERE = Column(vec3f(0.0), vec3f(0.0), vec3f(0.0), vec2f(0.0), 1e9, -1);
/// Place on page i: uv, and the share of the way in from its edge.
fn on_page(i: u32, p: vec3f, z: f32) -> vec3f {
  let g = P.pages[i]; if (dot(g.c.xyz, p) + g.c.w < 0.0) { return vec3f(0.0, 0.0, -1.0); }
  let q = vec2f(dot(g.e.xyz, p) + g.e.w, dot(g.n.xyz, p) + g.n.w) * (P.eye.w / (P.eye.w + z)) / g.k.y; return vec3f(0.5 + 0.5 * q, 1.0 - max(abs(q.x), abs(q.y)));
}
fn page_column(i: u32, uv: vec2f) -> Column {
  reads += 3u; let a = textureSampleLevel(t_heights, s_lin, uv, i, 0.0); let b = textureSampleLevel(t_ext, s_lin, uv, i, 0.0); let c = textureSampleLevel(t_kind, s_lin, uv, i, 0.0);
  return Column(vec3f(a.x, a.z, c.z * 20.48), vec3f(a.y, a.w, c.w * 20.48), b.xyz, c.xy, P.pages[i].k.x, i32(i));
}
fn blend(a: Column, b: Column, w: f32) -> Column { return Column(mix(b.b, a.b, w), mix(b.t, a.t, w), mix(b.k, a.k, w), mix(b.heap, a.heap, w), mix(b.tx, a.tx, w), a.page); }
fn column_at(p: vec3f, z: f32) -> Column {
  var got = NOWHERE; var w = 1.0;
  for (var i = 0u; i < P.frame.w; i++) { let q = on_page(i, p, z); if (q.z <= 0.004) { continue; } let c = page_column(i, q.xy);
    if (got.page >= 0) { return blend(got, c, w); } got = c; w = smoothstep(0.0, 0.12, q.z); if (q.z > 0.12) { break; } }
  return got;
}
/// How far a ray that climbs at sine m may go before its height has changed by g (down if positive, up if negative) on a round planet.
fn climb(m: f32, g: f32) -> f32 { let R = P.eye.w; let q = m * m - 2.0 * g / R; if (g < 0.0) { return select(R * (-m + sqrt(q)), -2.0 * g / (m + sqrt(q)), m > 0.0); } if (m >= 0.0 || q <= 0.0) { return 1e6; } return 2.0 * g / (-m + sqrt(q)); }
/// How far a ray climbing at sine m may go without meeting cloud, km; zero when some may be near. Water cloud and ice have spans of their own, as clear air
/// often lies between them. Every level of the map holds the lowest base and highest top in its block and the blocks around it, so a clear block
/// promises its own width in every direction.
var<private> hint: i32 = 2;
fn clear_at(p: vec3f, z: f32, m: f32) -> f32 {
  for (var i = P.frame.w; i > 0u; i--) { let q = on_page(i - 1u, p, z); if ((q.z < 0.15 && i < P.frame.w) || q.z < 0.01) { continue; }
    var l = clamp(hint, 0, i32(textureNumLevels(t_span)) - 1);
    // start where the last leap was found; look wider after a hit, narrower after a miss
    loop { reads++; let n = vec2f(textureDimensions(t_span, l)); let s = textureLoad(t_span, vec2i(q.xy * n), i - 1u, l); let over = z - vec2f(s.y + 1.0, s.w + 0.05); let under = vec2f(s.x - 0.4, s.z - 0.05) - z;
      if (all(max(over, under) > vec2f(0.0))) { hint = l + 1; let a = select(climb(m, -under.x), climb(m, over.x), over.x > 0.0); let b = select(climb(m, -under.y), climb(m, over.y), over.y > 0.0); return max(min(P.pages[i - 1u].k.y * 2.0 / n.x, min(a, b)), 0.05); }
      if (l == 0) { hint = 0; break; } l--; } }
  return 0.0;
}
fn slice_of(z: f32) -> f32 { return pow(clamp(z / P.right.w, 0.0, 1.0), 0.625) * (P.light.y - 1.0); }
fn height_of_slice(i: f32) -> f32 { return P.right.w * pow(i / (P.light.y - 1.0), 1.6); }
/// Depth toward the star (x) and onward (y) from the light volumes.
fn shade_at(p: vec3f, z: f32) -> vec2f {
  var got = vec2f(0.0); var w = 0.0; let h = slice_of(z); let depth = P.light.y * 4.0; let side = P.light.x;
  for (var i = 0u; i < P.frame.w; i++) { let q = on_page(i, p, z); if (q.z <= 0.01) { continue; } let uv = clamp(q.xy, vec2f(0.5 / side), vec2f(1.0 - 0.5 / side));
    reads++; let v = textureSampleLevel(t_shade, s_lin, vec3f(uv, (f32(i) * P.light.y + h + 0.5) / depth), 0.0).xy; if (w > 0.0) { got = mix(v, got, w); break; } got = v; w = smoothstep(0.0, 0.12, q.z); if (q.z > 0.12) { break; } }
  return exp2(got * 9.0) - 1.0;
}
struct Dens { water: f32, ice: f32, heap: f32 }
fn profile(z: f32, b: f32, t: f32, rb: f32, rt: f32) -> f32 { return clamp((z - b) / rb, 0.0, 1.0) * clamp((t - z) / rt, 0.0, 1.0); }
/// Mean extinction k times a profile becomes cloud of a natural density in a matching share of the space.
fn fill_(m: f32, k: f32, heap0: f32, solid: f32, u: f32, wd: f32, nw: f32) -> f32 {
  let heap = min(heap0, 1.0) * nw; if (heap < 0.02 || m <= 0.0) { return m; } let ks = max(solid, 1.25 * k); let f = clamp((m / ks - 0.13) * 3.4 + 0.10, 0.0, 1.15);
  return mix(m, ks * smoothstep(-wd, wd, f - u) * smoothstep(0.0, 0.12, f), heap);
}
/// Cloud at a point. foot: size being resolved, km. oct: how many sizes of billow.
fn density(p: vec3f, z0: f32, c0: Column, foot: f32, oct: u32) -> Dens {
  var c = c0; var z = z0; var u = 0.0; var wd = 1.0; let near = foot < 1.2 && z0 < max(c.t.x, c.t.y) + 0.9 && c.k.x + c.k.y > 0.0;
  let h2_ = c.t.y - c.b.y; let big = smoothstep(2.5, 7.0, h2_) * max(smoothstep(0.5, 6.0, c.k.y * h2_), smoothstep(0.1, 0.7, c.heap.x));
  if (near) {
    // one ladder of sizes for all cloud; the largest in use slides from 0.85 km in small cumulus to 3.4 km in towers
    let l0 = mix(0.85, 3.4, big); var am = 0.0; var tot = 0.0; var lost = 0.0; var v = vec3f(0.0); let b = to_body(p); var n = 0u;
    for (var o = 0u; o < 8u; o++) { let q = P.billow[o]; let l = 1.0 / (q.frac.w * 16.0); let on = clamp(log2(l0 / l) + 1.0, 0.0, 1.0); if (on < 0.01) { continue; } let a = on * pow(l / l0, 0.703); if (a < 0.075 && l < l0) { break; }
      let fade = select(0.0, clamp((l / foot - 2.2) / 2.6, 0.0, 1.0), n < oct); n++; tot += a * a; lost += a * a * (1.0 - fade * fade); if (fade <= 0.0) { continue; }
      reads++; let s = textureSampleLevel(t_block, s_rep, q.frac.xyz + b * q.frac.w, 0.0); am += s.x * a * fade; if (a > 0.19) { v += s.yzw * (2.0 * a * fade); } }
    u = 1.0 - cdf(am / (0.165 * sqrt(max(tot, 1e-6)))); wd = 0.09 + 0.6 * sqrt(lost / max(tot, 1e-6)); let hs = max(c.heap.y, big);
    if (hs > 0.05) { let q = p + (mat3x3f(P.axis[0].xyz, P.axis[1].xyz, P.axis[2].xyz) * v) * (l0 * 0.30 * hs * (1.0 - 0.75 * smoothstep(0.30, 1.0, foot))); let zq = height_of(q); let c2 = column_at(q, zq); if (c2.page >= 0) { c = c2; z = z0 + (zq - z0) * 0.8; } }
  }
  let nw = select(0.0, 1.0 - smoothstep(0.30, 0.95, foot), near); let h = c.t - c.b; var lo = 0.0; var de = 0.0; var hi = 0.0;
  if (c.k.x > 0.0 && h.x > 0.0) { let rb = 0.12 * h.x; let rt = mix(0.20, 0.34, c.heap.y) * h.x; lo = fill_(c.k.x * profile(z, c.b.x, c.t.x, rb, rt) * h.x / (h.x - 0.5 * (rb + rt)), c.k.x, c.heap.y * 1.3, 32.0, u, wd, nw); }
  if (c.k.y > 0.0 && h.y > 0.0) { let rb = min(0.10 * h.y, 0.5); let rt = min(0.14 * h.y, 1.1); de = fill_(c.k.y * profile(z, c.b.y, c.t.y, rb, rt) * h.y / (h.y - 0.5 * (rb + rt)), c.k.y, smoothstep(0.36, 0.6, c.heap.x), 17.0, u, wd, nw); }
  if (c.k.z > 0.0 && z0 > c.b.z && z0 < c.t.z) { let x = (z0 - c.b.z) / h.z; hi = c.k.z * 6.0 * x * (1.0 - x); }
  let ice = smoothstep(6.0, 10.0, z0); return Dens(lo + de * (1.0 - ice), hi + de * ice, select(c.heap.y, c.heap.x, z0 > c.t.x));
}
/// Depth through whole columns along a straight way, exact in height: each stretch takes one column and the share of its layers it crosses.
fn depth_columns(o: vec3f, d: vec3f, len: f32, n: u32, first: f32) -> f32 {
  var g = 1.6; if (first * f32(n) >= len) { g = 1.0001; } else { for (var i = 0; i < 6; i++) { let s = first * (pow(g, f32(n)) - 1.0) / (g - 1.0); g = max(1.0001, g * pow(len / s, 1.0 / f32(n))); } }
  var t = 0.0; var w = select(first, len / f32(n), first * f32(n) >= len); var s = 0.0; var z0 = height_of(o);
  for (var i = 0u; i < n; i++) { let m = o + d * (t + 0.5 * w); let z1 = height_of(o + d * (t + w)); let c = column_at(m, height_of(m)); let lo = min(z0, z1); let hi = max(z0, z1); let dz = max(hi - lo, 1e-4);
    let ov = clamp(min(c.t, vec3f(hi)) - max(c.b, vec3f(lo)), vec3f(0.0), vec3f(dz)); s += dot(max(c.k, vec3f(0.0)), ov) / dz * w; t += w; w *= g; z0 = z1; if (s > 510.0) { break; } }
  return s;
}
