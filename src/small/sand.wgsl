// The rays of the bed of sand (draw/sand.cpp and draw/grain.h of cloud/inner-zoom, line by line; twin: sand.ts). um, from the address. Light: paths of up to 40 corners through clear grains.
// Electrons: what a detector gets from each place. One sample a pixel and pass, added up while the view stands still; the first pass takes one pixel in sixteen.

struct Sand {
  eye: vec3f, px: f32,        // on the bed's axes; a pixel's width at the sheet
  right: vec3f, focal: f32,
  down: vec3f, lens: f32,     // radius of the lens
  back: vec3f, sharp: f32,    // way along the axis to where it is sharp
  size: vec2u, pass_no: u32, block: u32,
  lo: vec3f, cell: f32,
  n: vec3u, first_row: u32,
  sun: vec3f, field: f32,     // width of the view
  axis: vec3f, beams: f32,    // the way the top of our grain faces; share of the picture that electrons make
  sun_col: vec3f, sun_cos: f32,
  share: vec4f,               // of quartz, feldspar, scraps, shell, each with those before it
  share_dark: f32, list: u32, spare: vec2f,   // the same with the dark ones; where in `grid` the lists begin
}
@group(0) @binding(0) var<uniform> sand: Sand;
@group(0) @binding(1) var<storage, read> grains: array<vec4f>;   // middle, radius
@group(0) @binding(2) var<storage, read> ids: array<i32>;
@group(0) @binding(3) var<storage, read> grid: array<u32>;       // where each cell's list begins; the lists
@group(0) @binding(4) var<storage, read_write> sum: array<vec4f>;   // light, then electrons
@group(0) @binding(5) var shown: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(6) var<storage, read_write> levels: vec4f;

const PLANES = 13u;
// The grain at hand. All of it follows from its number, its size and its place.
var<private> held: i32 = -1;
var<private> gc: vec3f; var<private> gr: f32; var<private> gid: i32; var<private> ga: vec3f; var<private> gb: vec3f; var<private> gn: vec3f; var<private> gax: vec3f; var<private> ground: f32;
var<private> gp: array<vec4f, 13>; var<private> gd: array<vec4f, 5>; var<private> ge: array<vec3f, 5>; var<private> dents: u32;
fn take(i: i32) {
  if (i == held) { return; }
  held = i; let g = grains[i]; let h = ids[i]; gc = g.xyz; gr = g.w; gid = h;
  gn = on_ball(u01(hash1(h, 1)), u01(hash1(h, 2))); let x = beside(gn); let a = 6.2831853 * u01(hash1(h, 3)); ga = x.t * cos(a) + x.b * sin(a); gb = x.b * cos(a) - x.t * sin(a);
  gax = select(vec3f(1.08, 1.0 - 0.16 * u01(hash1(h, 11)), 0.94 - 0.24 * u01(hash1(h, 12))), vec3f(1.15, 1.0, 0.32), kind_of(h) == 3); ground = 0.10 + 0.26 * u01(hash1(h, 17));
  for (var k = 0; k < 13; k++) {
    let z = 1.0 - 2.0 * (f32(k) + 0.5) / 13.0; let ph = f32(k) * 2.399963 + hash2(h, 20, k); let s = sqrt(1.0 - z * z);
    gp[k] = vec4f(normalize(vec3f(s * cos(ph), s * sin(ph), z) + 0.55 * on_ball(hash2(h, 21, k), hash2(h, 22, k))), 0.70 + 0.24 * hash2(h, 23, k));
  }
  dents = u32(u01(hash1(h, 30)) * 5.0);
  for (var k = 0; k < i32(dents); k++) {
    let n = on_ball(hash2(h, 31, k), hash2(h, 32, k)); let R = 0.35 + 0.8 * hash2(h, 33, k); let dep = 0.03 + 0.10 * hash2(h, 34, k); let o = on_ball(hash2(h, 35, k), hash2(h, 36, k));
    gd[k] = vec4f(n * (0.80 + R - dep), R); ge[k] = n * 0.8 + normalize(o - n * dot(o, n)) * (R * 0.35);
  }
}
// 0 quartz, 1 feldspar, 2 scrap of rock, 3 shell, 4 dark heavy mineral, 5 garnet
fn kind_of(h: i32) -> i32 { let m = u01(hash1(h, 13)); let s = sand.share; return select(select(select(select(select(5, 4, m < sand.share_dark), 3, m < s.w), 2, m < s.z), 1, m < s.y), 0, m < s.x); }
struct Stone { ab: vec3f, milk: f32, stain: vec3f, n: f32, rough: f32, clear: bool }
fn stone() -> Stone {
  let q = u01(hash1(gid, 14)); let k = kind_of(gid); var o = Stone(vec3f(0.0), 0.0, vec3f(1.0), 1.54, 0.1 + 0.28 * u01(hash1(gid, 15)), true);
  if (k == 0) { o.milk = select(select(0.03, 0.006, q < 0.8), 0.0006, q < 0.5); o.ab = vec3f(0.00002, 0.00005, 0.00012); let s = u01(hash1(gid, 16)); o.stain = 1.0 - vec3f(0.012, 0.09, 0.24) * (s * s * s); }
  else if (k == 1) { o.milk = 0.05; o.ab = select(vec3f(0.0005, 0.0007, 0.0011), vec3f(0.0004, 0.0016, 0.0022), q < 0.5); o.stain = vec3f(0.99, 0.97, 0.94); }
  else if (k == 2) { o.ab = mix(vec3f(0.22, 0.20, 0.18), vec3f(0.36, 0.25, 0.18), q); o.clear = false; }
  else if (k == 3) { o.milk = 0.06; o.n = 1.6; o.ab = vec3f(0.0004, 0.0008, 0.0013); }
  else if (k == 4) { o.ab = vec3f(0.03, 0.028, 0.03); o.rough = 0.15; o.clear = false; }
  else { o.n = 1.77; o.ab = vec3f(0.0012, 0.012, 0.009); }
  return o;
}
fn sends(h: i32) -> f32 { let k = kind_of(h); return select(select(select(select(select(1.15, 1.22, k == 4), 1.06, k == 3), 1.04, k == 2), 1.0, k == 1), 1.0, k == 0); }
fn own(p: vec3f) -> vec3f { let e = p - gc; return vec3f(dot(ga, e), dot(gb, e), dot(gn, e)); }
fn out_of(q: vec3f) -> vec3f { return ga * q.x + gb * q.y + gn * q.z; }

// Small things that sit in cells on the skin: V-shaped blows (0), etch pits (1), chips that stick (2). n: the way out there.
fn marks(q: vec3f, n: vec3f, size: f32, share: f32, deep: f32, s: i32, form: i32, fp: f32) -> f32 {
  let vis = ramp(1.0, 3.5, size / fp); if (vis <= 0.0) { return 0.0; }
  let c = vec3i(floor(q / size - 0.5)); let ax = beside(n); var o = 0.0;
  for (var k = 0; k < 8; k++) {
    let i = c + vec3i(k & 1, (k >> 1u) & 1, k >> 2u); let h = bitcast<i32>(endh(mixh(mixh(mixh(mixh(0x9e3779b9u, bitcast<u32>(i.x)), bitcast<u32>(i.y)), bitcast<u32>(i.z)), bitcast<u32>(s))));
    if (u01(bitcast<u32>(h)) > share) { continue; }
    // The cell's corner is taken off first: a place far from the grain's middle would lose what is small.
    let e0 = (q - vec3f(i) * size) - vec3f(u01(hash1(h, 1)), u01(hash1(h, 2)), u01(hash1(h, 3))) * size; let z = dot(e0, n);
    if (abs(z) > 0.5 * size) { continue; }
    let e = e0 - n * z; let x = dot(e, ax.t); let y = dot(e, ax.b); let r = size * (0.12 + 0.24 * u01(hash1(h, 4))); let fade = ramp(0.5, 0.3, abs(z) / size); let an = select(6.2831853 * u01(hash1(h, 5)), 0.0, form == 1);
    let X = x * cos(an) + y * sin(an); let Y = y * cos(an) - x * sin(an);
    if (form == 0) { let u = max(abs(X) * 1.9 + Y, -Y) / r; if (u < 1.0) { o -= fade * deep * r * (1.0 - u) * (0.5 + 0.5 * ramp(-0.7, 0.8, Y / r)); } }
    else if (form == 1) { let u = max(max(X * 0.866 + Y * 0.5, -X * 0.866 + Y * 0.5), -Y) / (r * 0.6); if (u < 1.0) { o -= fade * deep * r * min(1.0 - u, 0.55); } }
    else { let u = max(max(abs(X) / r, abs(Y) / (r * (0.4 + 0.6 * u01(hash1(h, 6))))), (abs(X) + abs(Y) * 1.2) / (r * 1.35)); if (u < 1.0) { o += fade * deep * r * ramp(1.0, 0.82, u) * (1.0 + 0.5 * X / r); } }
  }
  return vis * o;
}
// Height of the skin over the plain form.
fn skin(l: vec3f, p: vec3f, fp: f32) -> f32 {
  let q = own(p); let n = normalize(l / gax); let k = 0.5 + 0.5 * noise(q / 95.0, gid ^ 31); let worn = ramp(0.25, 0.75, k); let id = gid;
  var h = gr * 0.035 * octaves(q, gr * 0.9, gr * 0.2, 1.0, fp, id ^ 1) + 0.42 * (1.0 - 0.75 * worn) * octaves(q, 24.0, 0.9, 1.05, fp, id ^ 2); var stuck = 0.0;
  if (fp < 9.0) { h += 0.5 * marks(q, n, 17.0, 0.5, 0.30, id ^ 41, 0, fp) + marks(q, n, 7.0, 0.32 * (1.2 - worn), 0.32, id ^ 42, 0, fp); }
  if (fp < 2.0) { stuck = marks(q, n, 9.0, 0.10, 0.30, id ^ 43, 2, fp) + marks(q, n, 3.1, 0.16 * k, 0.5, id ^ 44, 2, fp); }
  if (fp < 0.3) { h += marks(q, n, 0.85, 0.30 * worn + 0.05, 0.16, id ^ 45, 1, fp) + marks(q, n, 0.33, 0.22 * worn, 0.10, id ^ 46, 1, fp); stuck += marks(q, n, 0.9, 0.06, 0.45, id ^ 47, 2, fp); h += 0.0045 * octaves(q, 0.9, 0.02, 1.25, fp, id ^ 3); }
  if (stuck > 0.0) { return h + stuck; }   // chips are other stones: no ledges of this crystal run over them
  if (fp < 0.06) {
    // Trains of ledges of the crystal: risers of 90, 21 and 4 nm.
    let z = dot(p, sand.axis); let rise = vec3f(0.09, 0.021, 0.0042);
    for (var a = 0; a < 3; a++) {
      let H = rise[a]; let w = 0.9 * select(ramp(H * 0.28, H * 0.09, fp), ramp(H * 26.0, H * 9.0, fp), a < 2); if (w <= 0.0) { continue; }
      let s = z / H + 0.7 * noise(q / (H * 260.0), id ^ (60 + a)) + 0.10 * noise(q / (H * 40.0), id ^ (70 + a)); let f = s - floor(s); h -= w * H * 0.5 * select((1.0 - f) / 0.1, f / 0.9, f < 0.9);
    }
  }
  return h;
}
// Under 0 in the solid of the grain at hand. fp: size of a pixel there. Not a true distance; its slope stays under 1.35.
fn solid(p: vec3f, fp: f32) -> f32 {
  let l = own(p) / gax / gr; var d = dot(gp[0].xyz, l) - gp[0].w;
  for (var cut_i = 1; cut_i < 13; cut_i++) { d = smax(d, dot(gp[cut_i].xyz, l) - gp[cut_i].w, ground); }
  let wide = gr * gax.z; if (d > 0.35) { return d * wide; }
  for (var dent = 0; dent < i32(dents); dent++) {
    var q = gd[dent].w - length(l - gd[dent].xyz);
    if (q > -0.25) { let ra = length(l - ge[dent]); if (fp < 4.0) { q += ramp(4.0, 1.2, fp) * (0.10 + 0.35 * ra) * (1.1 / gr) * (abs(sin(ra * gr / 7.5 + 1.4 * noise(l * 3.0, gid ^ 8))) - 0.5); } d = smax(d, q, 9.0 / gr); }
  }
  let far = d * wide; let B = 0.075 * gr + 2.0;
  if (far > 1.6 * B) { return far - B; }
  if (far < -1.6 * B) { return far + B; }
  return far - skin(l, p, fp);
}
fn side(p: vec3f, fp: f32) -> vec3f {
  let e = max(fp * 0.7, gr * 1e-6);
  return normalize(vec3f(solid(p + vec3f(e, 0.0, 0.0), fp) - solid(p - vec3f(e, 0.0, 0.0), fp), solid(p + vec3f(0.0, e, 0.0), fp) - solid(p - vec3f(0.0, e, 0.0), fp), solid(p + vec3f(0.0, 0.0, e), fp) - solid(p - vec3f(0.0, 0.0, e), fp)));
}
// Later corners of light meet the plain cut form, solved exactly. Its normal is blended over the rounded edges.
fn plain(p: vec3f) -> vec3f {
  let l = own(p) / gax / gr; var best = -1e9; for (var a = 0; a < 13; a++) { best = max(best, dot(gp[a].xyz, l) - gp[a].w); }
  let k = 5.0 / (ground + 0.05); var n = vec3f(0.0); for (var a = 0; a < 13; a++) { n += gp[a].xyz * exp((dot(gp[a].xyz, l) - gp[a].w - best) * k); }
  return normalize(out_of(n / gax));
}
// Where the ray goes in and out; x over y: past it.
fn cut(o: vec3f, d: vec3f) -> vec2f {
  let l = own(o) / gax / gr; let q = vec3f(dot(ga, d), dot(gb, d), dot(gn, d)) / gax / gr; let inn = ground * 0.16; var a = -1e18; var b = 1e18;
  for (var i = 0; i < 13; i++) { let k = dot(gp[i].xyz, q); let e = gp[i].w - inn - dot(gp[i].xyz, l); if (k > 0.0) { b = min(b, e / k); } else if (k < 0.0) { a = max(a, e / k); } else if (e < 0.0) { return vec2f(1.0, 0.0); } }
  return select(vec2f(1.0, 0.0), vec2f(a, b), a <= b && b > 0.0);
}
struct Met { t: f32, g: i32 }
// skip over -2: plain forms only, leaving that grain out.
fn walk(o: vec3f, d0: vec3f, px: f32, spread: f32, reach: f32, skip: i32) -> Met {
  let d = select(d0, vec3f(1e-9), abs(d0) < vec3f(1e-9)); let a = (sand.lo - o) / d; let b = (sand.lo + vec3f(sand.n) * sand.cell - o) / d;
  let t0 = max(max(max(min(a.x, b.x), min(a.y, b.y)), min(a.z, b.z)), 0.0); let t1 = min(min(min(max(a.x, b.x), max(a.y, b.y)), max(a.z, b.z)), reach);
  var best = Met(reach, -1); if (t0 >= t1) { return best; }
  var c = clamp(vec3i(floor((o + d * t0 - sand.lo) / sand.cell)), vec3i(0), vec3i(sand.n) - 1); var tm = (sand.lo + (vec3f(c) + select(vec3f(0.0), vec3f(1.0), d > vec3f(0.0))) * sand.cell - o) / d;
  let td = sand.cell / abs(d); let way = select(vec3i(-1), vec3i(1), d > vec3f(0.0)); var seen = array<i32, 8>(-1, -1, -1, -1, -1, -1, -1, -1); var ns = 0u;
  for (var step = 0u; step < 900u; step++) {
    let at = (u32(c.z) * sand.n.y + u32(c.y)) * sand.n.x + u32(c.x);
    for (var i = grid[at]; i < grid[at + 1u]; i++) {
      let g = i32(grid[sand.list + i]); if (g == skip || any(vec4i(seen[0], seen[1], seen[2], seen[3]) == vec4i(g)) || any(vec4i(seen[4], seen[5], seen[6], seen[7]) == vec4i(g))) { continue; }
      seen[ns & 7u] = g; ns++;
      let ball = grains[g]; let e = o - ball.xyz; let m = dot(e, d); let near = e - d * m; let R = ball.w * 1.16; let q2 = R * R - dot(near, near); if (q2 < 0.0) { continue; }
      let q = sqrt(q2); if (q - m <= 0.0 || max(-m - q, 0.0) > best.t) { continue; }
      take(g);
      if (skip > -2) { let x = cut(o, d); if (x.x > 0.0 && x.x < best.t && x.x <= x.y) { best = Met(x.x, g); } continue; }
      let end = min(q - m, best.t); var t = max(-m - q, 0.0); var last = t; var fl = 1.0;
      for (var k = 0u; k < 160u && t < end; k++) {
        let fp = max(px + spread * t, gr * 1e-7); let f = solid(o + d * t, fp);
        if (f < fp * 0.12) { if (f < 0.0 && k > 0u && fl > 0.0) { t = last + (t - last) * fl / (fl - f); } best = Met(t, g); break; }
        last = t; fl = f; t += max(f * 0.72, fp * 0.25);
      }
    }
    let axis = select(select(2u, 1u, tm.y < tm.z), select(2u, 0u, tm.x < tm.z), tm.x < tm.y);
    if (best.g >= 0 && best.t <= tm[axis]) { break; }
    c[axis] += way[axis]; if (c[axis] < 0 || c[axis] >= i32(sand.n[axis]) || tm[axis] > t1) { break; }
    tm[axis] += td[axis];
  }
  return best;
}
fn sky(d: vec3f) -> vec3f { let t = clamp(d.z, -0.2, 1.0); let c = select(mix(vec3f(0.95, 0.92, 0.9), vec3f(0.30, 0.48, 0.85), pow(max(t, 0.0), 0.45)), vec3f(0.22, 0.19, 0.15), t < 0.0); return c * 0.55 + vec3f(1.0, 0.75, 0.5) * (0.9 * pow(max(dot(d, sand.sun), 0.0), 24.0)); }
fn fres(c: f32, n: f32) -> f32 { let s2 = (1.0 - c * c) / (n * n); if (s2 >= 1.0) { return 1.0; } let ct = sqrt(1.0 - s2); let a = (c - n * ct) / (c + n * ct); let b = (n * c - ct) / (n * c + ct); return 0.5 * (a * a + b * b); }
fn rough(n: vec3f, s: f32) -> vec3f { let x = beside(n); let u = max(chance(), 1e-7); let a = 6.2831853 * chance(); let m = s * sqrt(-log(u)); return normalize(n + x.t * (m * cos(a)) + x.b * (m * sin(a))); }
// Light along one path.
fn path(o0: vec3f, d0: vec3f, px: f32, spread: f32) -> vec3f {
  var o = o0; var d = d0; var L = vec3f(0.0); var T = vec3f(1.0); var inn = false; var g = -2;
  for (var k = 0; k < 40; k++) {
    var p: vec3f; var n: vec3f;
    if (inn) {
      take(g); let s = stone(); let x = cut(o, d); let t = select(0.0, max(x.y, 0.0), x.x <= x.y);
      if (s.milk > 0.0) {
        let q = -log(max(chance(), 1e-7)) / s.milk;
        if (q < t) { T *= exp(-s.ab * q); o += d * q; let u = chance(); d = on_ball(u, chance()); if (k > 5) { let m = max(T.x, max(T.y, T.z)); if (chance() > m) { break; } T /= m; } continue; }
      }
      T *= exp(-s.ab * t); p = o + d * t; n = -plain(p);
    } else {
      let h = walk(o, d, px, spread, 1e18, select(-2, g, k > 0));
      if (h.g < 0) { if (dot(d, sand.sun) > sand.sun_cos) { L += T * sand.sun_col; } L += T * sky(d); break; }
      g = h.g; take(g); p = o + d * h.t; if (k > 0) { n = plain(p); } else { n = side(p, px + spread * h.t); }
    }
    let G = stone(); if (dot(n, d) > -1e-3) { n = normalize(n - d * (dot(n, d) + 0.02)); }
    var m = rough(n, G.rough + select(0.0, 0.05, k > 0)); if (dot(m, d) > -1e-3) { m = n; } let c = -dot(m, d);
    if (G.clear) {
      if (chance() < fres(c, select(G.n, 1.0 / G.n, inn))) { d += m * (2.0 * c); if (dot(d, n) < 0.0) { d -= n * (2.0 * dot(d, n)); } }
      else { let e = select(1.0 / G.n, G.n, inn); let q = max(0.0, 1.0 - e * e * (1.0 - c * c)); d = normalize(d * e + m * (e * c - sqrt(q))); if (dot(d, n) > 0.0) { d -= n * (2.0 * dot(d, n) + 0.01); } inn = !inn; }
      T *= G.stain;
    } else {
      if (chance() < fres(c, 1.6)) { d += m * (2.0 * c); } else { let x = beside(n); let u = chance(); let a = 6.2831853 * chance(); d = sqrt(u) * (x.t * cos(a) + x.b * sin(a)) + n * sqrt(1.0 - u); T *= G.ab; }
      if (dot(d, n) < 0.0) { d -= n * (2.0 * dot(d, n)); }
    }
    o = p; d = normalize(d); if (k > 5) { let q = min(0.97, max(T.x, max(T.y, T.z))); if (chance() > q) { break; } T /= q; }
  }
  return min(L, vec3f(6.0));
}
// Electrons the detector gets from one place: tilt (a longer way inside the layer they escape from), thin edges, the detector's side, those caught again in hollows.
fn beam(p: vec3f, n: vec3f, view: vec3f, det: vec3f, px: f32, g: i32) -> f32 {
  let c = clamp(-dot(n, view), 0.08, 1.0); let tilt = min(1.0 / c, 3.2) - 1.0; let to_det = 0.5 + 0.5 * dot(n, det); let close = px < 0.4; var open = 0.0; let gives = sends(gid);
  for (var i = 0; i < 10; i++) {
    let u = (f32(i) + chance()) / 10.0; var d = on_ball(u, chance()); if (dot(d, n) < 0.0) { d = -d; }
    if (close) { take(g); let q = px * pow(40.0, (f32(i) + chance()) / 10.0) * 1.5; open += clamp(0.5 + 0.75 * solid(p + d * q, max(px, q * 0.3)) / q, 0.0, 1.0); }
    else { let reach = 60.0 * px; let h = walk(p + n * (px * 0.6), d, px * 1.5, 0.0, reach, -2); open += select(1.0, 0.55 * h.t / reach, h.g >= 0); }
  }
  return gives * (0.34 + 0.30 * tilt + 0.34 * to_det) * (select(0.12, 0.42, close) + select(0.88, 0.58, close) * pow(open / 10.0, 1.25));
}

@compute @workgroup_size(8, 8) fn sand_light(@builtin(global_invocation_id) id: vec3u) {
  let at = id.xy * sand.block + vec2u(0u, sand.first_row);   // the strip that begins at first_row
  if (any(at >= sand.size)) { return; }
  seed = endh(mixh(mixh(mixh(mixh(0x9e3779b9u, at.x), at.y), sand.pass_no), 77u));
  let q2 = (vec2f(at) + vec2f(chance(), chance()) - 0.5 * vec2f(sand.size)) / sand.focal * sand.sharp; let foc = sand.eye + sand.right * q2.x + sand.down * q2.y - sand.back * sand.sharp; let i = at.y * sand.size.x + at.x;
  if (sand.beams < 0.996) {
    let a = 6.2831853 * chance(); let q = sand.lens * sqrt(chance()); let o = sand.eye + sand.right * (q * cos(a)) - sand.down * (q * sin(a));
    sum[i] += vec4f(path(o, normalize(foc - o), 0.0, sand.px / sand.sharp), 1.0);
  }
  if (sand.beams > 0.004) {
    // The beam comes down along the axis, everywhere alike. It begins near by, where a number of 32 bits still tells a nanometre.
    let high = max(3.0 * sand.field, 1200.0); let d = -sand.back; let h = walk(foc + sand.back * high, d, sand.px, 0.0, 1e18, -2); var v = 0.0;
    if (h.g >= 0) { take(h.g); let p = foc + sand.back * (high - h.t); v = beam(p, side(p, sand.px), d, normalize(sand.right * 0.75 - sand.down * 0.55 + sand.back * 0.3), sand.px, h.g); }
    sum[sand.size.x * sand.size.y + i] += vec4f(vec3f(v), 1.0);
  }
}

// quartz.py, beam: the electrons' exposure from the middle and the spread of the picture. levels.x: exposure of the light (film.wgsl); y, z: those two.
@compute @workgroup_size(1) fn sand_levels() {
  let all = sand.size.x * sand.size.y; let step = film_step(sand.size); let light = film_exposure(sand.size, 0.15); if (light > 0.0) { levels.x = light; }
  var bins: array<f32, 96>; var m = 0.0;
  for (var y = 0u; y < sand.size.y; y += step.y) { for (var x = 0u; x < sand.size.x; x += step.x) { let b = sum[all + y * sand.size.x + x]; if (b.w > 0.0) { bins[u32(clamp(b.x / b.w * 48.0, 0.0, 95.0))] += 1.0; m += 1.0; } } }
  if (m > 0.0) { var c = 0.0; var q = vec3f(-1.0); for (var k = 0u; k < 96u; k++) { let to = c + bins[k]; for (var j = 0; j < 3; j++) { let want = m * vec3f(0.1, 0.5, 0.9)[j]; if (q[j] < 0.0 && to >= want) { q[j] = (f32(k) + (want - c) / max(bins[k], 1.0)) / 48.0; } } c = to; } levels.y = max(q.y, 1e-3); levels.z = max((q.z - q.x) / levels.y / 2.56, 0.03); }
}
@compute @workgroup_size(8, 8) fn sand_show(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= sand.size)) { return; }
  var c = vec3f(0.0); if (sand.beams < 0.996) { c = filmed(cleaned(vec2i(id.xy), sand.size) * levels.x) * (1.0 - sand.beams); }
  if (sand.beams > 0.004) {
    let all = sand.size.x * sand.size.y; var s = sum[all + id.y * sand.size.x + id.x]; if (s.w == 0.0) { let q = id.xy / 4u * 4u; s = sum[all + q.y * sand.size.x + q.x]; }
    // Counted: some ninety a place at the middle, the same grain as long as the view stands.
    seed = endh(mixh(mixh(0x9e3779b9u, id.x), id.y)); let a = s.x / max(s.w, 1.0) / levels.y; let dice = sqrt(-2.0 * log(max(chance(), 1e-7))) * cos(6.2831853 * chance());
    c += clamp(0.40 + (a + dice * sqrt(max(a, 0.0) / 90.0) - 1.0) * min(0.15 / levels.z, 2.2), 0.0, 1.0) * vec3f(1.0, 1.0, 0.985) * sand.beams;
  }
  textureStore(shown, id.xy, vec4f(c, 1.0));
}
