// The light among cells of Astrophage: the first pass's path tracer (cloud/research-base, tracer.cpp), line by line. Triangles in a tree of boxes for each kind, one more tree over their copies; thin
// black leaves, clear flesh, plain skins, haze outside and inside clear bodies, soft glows. Lengths in cells' radii, light in units of the star's middle. One light path a point and
// pass, added up while the view stands still; the first pass takes one point in sixteen. The file star-noise.wgsl stands before this text.

struct Cells {
  eye: vec3f, focal: f32,
  right: vec3f, lens: f32,        // half the lens
  down: vec3f, focus: f32,        // way to what is sharp
  ahead: vec3f, star: f32,        // brightness of the star's middle below; 0: none
  size: vec2u, pass_no: u32, block: u32,
  first_row: u32, copies: u32, stuffs: u32, glows: u32,
  low: vec3f, deep: u32,          // corners of all that glows; most bounces
  high: vec3f, grain: f32,        // of the star's surface
  sky: vec3f, mode: u32,          // light from above; 0 seen, 1 own heat, 2 the drive's line
  earth: vec3f, heat: f32,        // light from below, where there is no star; a black body's light at the shells' warmth
  halo: vec3f, halo_light: f32,   // toward a sun behind haze
  haze: vec3f, thick: f32,        // what haze gives back of light, and its loss a length
  line: f32, lean: f32, seed: u32, spare: u32,   // the drive's line; how far haze throws light forward
}
@group(0) @binding(0) var<uniform> cells: Cells;
@group(0) @binding(5) var<storage, read_write> sum: array<vec4f>;
@group(0) @binding(6) var shown: texture_storage_2d<rg32uint, write>;

const PI2 = 6.2831853;
const FAR = 1e9;
// #cells: from here to the next such mark the room is one of cells; a room of swarms has swarm.wgsl there.
@group(0) @binding(1) var<storage, read> nodes: array<vec4u>;     // tree.ts: low corner, first; high corner, how many
@group(0) @binding(2) var<storage, read> corners: array<vec4u>;   // place, there; normal, wear, face and thinness
@group(0) @binding(3) var<storage, read> tris: array<u32>;
@group(0) @binding(4) var<storage, read> rows: array<vec4f>;      // four a copy, four a stuff, two a glow

var<private> chance_now: u32;
fn chance() -> f32 { chance_now ^= chance_now << 13u; chance_now ^= chance_now >> 17u; chance_now ^= chance_now << 5u; return f32(chance_now >> 8u) * (1.0 / 16777216.0); }
fn unit3(v: vec3f) -> vec3f { return v / max(length(v), 1e-20); }
struct Sides { a: vec3f, b: vec3f }
fn sides(n: vec3f) -> Sides { let a = unit3(cross(select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(n.z) < 0.9), n)); return Sides(a, cross(n, a)); }

fn box_far(low: vec3f, high: vec3f, o: vec3f, i: vec3f, best: f32) -> f32 {
  let a = (low - o) * i; let b = (high - o) * i; let l = min(a, b); let h = max(a, b);
  let from_ = max(max(l.x, l.y), max(l.z, 0.0)); let to = min(h.x, min(h.y, h.z));
  return select(1e30, from_, to >= from_ && from_ < best);
}
fn node_far(n: u32, o: vec3f, i: vec3f, best: f32) -> f32 { return box_far(bitcast<vec3f>(nodes[2u * n].xyz), bitcast<vec3f>(nodes[2u * n + 1u].xyz), o, i, best); }
fn over(d: vec3f) -> vec3f { return 1.0 / select(d, vec3f(1e-12), abs(d) < vec3f(1e-12)); }
struct Met { t: f32, copy: u32, tri: u32, u: f32, v: f32 }
const NOBODY = 0xffffffffu;
fn row_turn(c: u32) -> mat3x3f { return transpose(mat3x3f(rows[4u * c + 1u].xyz, rows[4u * c + 2u].xyz, rows[4u * c + 3u].xyz)); }   // to a copy's own axes
fn meet_kind(c: u32, o: vec3f, d: vec3f, was: Met) -> Met {
  var met = was;
  let at = rows[4u * c]; let m = row_turn(c); let O = m * ((o - at.xyz) / at.w); let D = m * d; let i = over(D);
  var best = met.t / at.w;
  var stack: array<u32, 40>; var n = 1u; stack[0] = u32(rows[4u * c + 1u].w);
  while (n > 0u) {
    n--; let q = stack[n]; let first = nodes[2u * q].w; let many = nodes[2u * q + 1u].w;
    if (many > 0u) {
      for (var t = first; t < first + many; t++) {
        let A = corners[2u * tris[3u * t]]; let B = corners[2u * tris[3u * t + 1u]]; let C = corners[2u * tris[3u * t + 2u]];
        let a = bitcast<vec3f>(A.xyz); let e = bitcast<vec3f>(B.xyz) - a; let f = bitcast<vec3f>(C.xyz) - a;
        let h = cross(D, f); let det = dot(e, h);
        if (abs(det) < 1e-14) { continue; }
        let z = O - a; let u = dot(z, h) / det;
        if (u < 0.0 || u > 1.0) { continue; }
        let r = cross(z, e); let v = dot(D, r) / det;
        if (v < 0.0 || u + v > 1.0) { continue; }
        let l = dot(f, r) / det;
        if (l < 2e-5 || l >= best) { continue; }
        if ((1.0 - u - v) * bitcast<f32>(A.w) + u * bitcast<f32>(B.w) + v * bitcast<f32>(C.w) <= 0.0) { continue; }
        best = l; met = Met(l * at.w, c, t, u, v);
      }
      continue;
    }
    let x = node_far(first, O, i, best); let y = node_far(first + 1u, O, i, best); let near_first = x < y;
    let l = select(x, y, near_first);
    if (l < 1e29 && n < 40u) { stack[n] = select(first, first + 1u, near_first); n++; }
    if (min(x, y) < 1e29 && n < 40u) { stack[n] = select(first + 1u, first, near_first); n++; }
  }
  return met;
}
fn meet(o: vec3f, d: vec3f) -> Met {
  var met = Met(FAR, NOBODY, 0u, 0.0, 0.0);
  let i = over(d); var stack: array<u32, 32>; var n = 1u; stack[0] = 0u;
  if (node_far(0u, o, i, met.t) > 1e29) { return met; }
  while (n > 0u) {
    n--; let q = stack[n];
    if (node_far(q, o, i, met.t) > 1e29) { continue; }
    let first = nodes[2u * q].w; let many = nodes[2u * q + 1u].w;
    if (many > 0u) { for (var c = first; c < first + many; c++) { met = meet_kind(c, o, d, met); } continue; }
    let x = node_far(first, o, i, met.t); let y = node_far(first + 1u, o, i, met.t); let near_first = x < y;
    if (max(x, y) < 1e29 && n < 32u) { stack[n] = select(first, first + 1u, near_first); n++; }
    if (min(x, y) < 1e29 && n < 32u) { stack[n] = select(first + 1u, first, near_first); n++; }
  }
  return met;
}
// What a ray meets when it misses everything: the star below, a sky with a slow change, and the ring of light that haze throws round a sun.
fn round_about(d: vec3f) -> vec3f {
  let c = -d.z;
  var o = mix(cells.sky, cells.earth, sn_smooth(-1.0, 1.0, c));
  if (cells.star > 0.0) {
    let m = sn_smooth(-0.01, 0.01, c - 0.035);
    if (m > 0.0) {
      let mu = sqrt(max(c, 0.0));
      let g = 1.0 + cells.grain * sn_fbm(d * (4.0 / max(c, 0.05)), cells.seed, 3u, 0.5) * sn_smooth(0.05, 0.3, c);
      o += vec3f(0.42 + 0.58 * mu, 0.34 + 0.66 * mu, 0.24 + 0.76 * mu) * (cells.star * m * g);
    }
  }
  if (cells.halo_light > 0.0) { let g = cells.lean; o += vec3f(cells.halo_light * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * dot(d, cells.halo), 1.5)); }
  return o;
}
fn erf1(x: f32) -> f32 { let a = abs(x); let t = 1.0 / (1.0 + 0.3275911 * a); let y = 1.0 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-min(a * a, 80.0)); return select(-y, y, x >= 0.0); }
fn glowing(o: vec3f, d: vec3f, end: f32) -> vec3f {
  var L = vec3f(0.0);
  if (cells.glows == 0u || box_far(cells.low, cells.high, o, over(d), end) > 1e29) { return L; }
  let base = 4u * (cells.copies + cells.stuffs);
  for (var k = 0u; k < cells.glows; k++) {
    let g = rows[base + 2u * k]; let q = o - g.xyz; let b = -dot(q, d); let off = q + d * b; let h = dot(off, off) / (g.w * g.w);
    if (h > 9.0) { continue; }
    let e = 0.5 * (erf1((end - b) / (1.4142 * g.w)) + erf1(b / (1.4142 * g.w)));
    L += rows[base + 2u * k + 1u].xyz * (exp(-0.5 * h) * 2.5066 * g.w * max(e, 0.0));
  }
  return L;
}
fn henyey(d: vec3f, g: f32) -> vec3f {
  let u = chance(); var c = 1.0 - 2.0 * u;
  if (abs(g) >= 0.01) { let q = (1.0 - g * g) / (1.0 - g + 2.0 * g * u); c = (1.0 + g * g - q * q) / (2.0 * g); }
  let s = sqrt(max(1.0 - c * c, 0.0)); let a = PI2 * chance(); let x = sides(d);
  return unit3(d * c + x.a * (s * cos(a)) + x.b * (s * sin(a)));
}
fn fresnel(c: f32, n: f32) -> f32 { let q = 1.0 - (1.0 - c * c) / (n * n); if (q <= 0.0) { return 1.0; } let s = sqrt(q); let a = (c - n * s) / (c + n * s); let b = (n * c - s) / (n * c + s); return 0.5 * (a * a + b * b); }
fn unfolded(w: u32) -> vec3f {
  let e = vec2f(f32(w & 0xffffu), f32(w >> 16u)) / 65535.0 * 2.0 - 1.0; let z = 1.0 - abs(e.x) - abs(e.y); let t = max(-z, 0.0);
  return normalize(vec3f(e.x + select(t, -t, e.x >= 0.0), e.y + select(t, -t, e.y >= 0.0), z));
}
struct Stuff { kind: u32, R0: f32, rough: f32, vary: f32, through: f32, ior: f32, thick: f32, lean: f32, white: vec3f, bump: f32, loss: vec3f, fine: f32 }
fn stuff_of(i: u32) -> Stuff { let o = 4u * (cells.copies + i); let a = rows[o]; let b = rows[o + 1u]; let c = rows[o + 2u]; let e = rows[o + 3u]; return Stuff(u32(a.x), a.y, a.z, a.w, b.x, b.y, b.z, b.w, c.xyz, c.w, e.xyz, e.w); }

fn tent(a: f32) -> f32 { return select(1.0 - sqrt(max(2.0 - 2.0 * a, 0.0)), sqrt(2.0 * a) - 1.0, a < 0.5); }
fn path(at: vec2u) -> vec3f {
  chance_now = sn_hash(i32(at.x), i32(at.y), 77, cells.seed) | 1u; for (var s = 0; s < 4; s++) { _ = chance(); }
  let r0 = chance(); let r1 = chance(); let s = f32(cells.pass_no);
  chance_now = sn_hash(i32(at.x), i32(at.y), 1000 + i32(cells.pass_no), cells.seed) | 1u; for (var k = 0; k < 4; k++) { _ = chance(); }
  let q2 = (vec2f(at) + 0.5 + vec2f(tent(fract(r0 + s * 0.7548777)), tent(fract(r1 + s * 0.5698403))) - 0.5 * vec2f(cells.size)) / cells.focal;
  var o = cells.eye; var d = cells.ahead + cells.right * q2.x + cells.down * q2.y;
  if (cells.lens > 0.0) { let to = o + d * cells.focus; let q = sqrt(chance()) * cells.lens; let z = PI2 * chance(); o += cells.right * (q * cos(z)) - cells.down * (q * sin(z)); d = to - o; }
  d = unit3(d);
  var T = vec3f(1.0); var L = vec3f(0.0);
  var inside = -1; var depth = 0; var nest: array<i32, 8>;
  for (var k = 0u; k <= cells.deep; k++) {
    let met = meet(o, d); let hit = met.copy != NOBODY;
    var thick = cells.thick; var within: Stuff;
    if (inside >= 0) { within = stuff_of(u32(inside)); thick = within.thick; }
    var free = FAR; if (thick > 0.0) { free = -log(max(chance(), 1e-9)) / thick; }
    let end = min(met.t, free);
    L += T * glowing(o, d, end);
    if (inside >= 0) { T *= exp(-within.loss * end); }
    if (free < met.t && inside < 0) { L += T * cells.haze * round_about(henyey(d, cells.lean)); break; }   // haze goes on for ever: what it scatters in is the same sky, taken once
    if (free < met.t) {
      o += d * free; T *= within.white; d = henyey(d, within.lean);
      if (k > 6u) { let q = min(0.95, max(T.x, max(T.y, T.z))); if (chance() > q) { break; } T /= q; }
      continue;
    }
    if (!hit) { L += T * round_about(d); break; }
    if (k == cells.deep) { break; }
    let c = met.copy; let size = rows[4u * c].w; let turn = transpose(row_turn(c)); let name = u32(rows[4u * c + 2u].w); let m = stuff_of(name);
    let i0 = 2u * tris[3u * met.tri]; let i1 = 2u * tris[3u * met.tri + 1u]; let i2 = 2u * tris[3u * met.tri + 2u]; let w = vec3f(1.0 - met.u - met.v, met.u, met.v);
    let p0 = bitcast<vec3f>(corners[i0].xyz); let p1 = bitcast<vec3f>(corners[i1].xyz); let p2 = bitcast<vec3f>(corners[i2].xyz); let a0 = corners[i0 + 1u]; let a1 = corners[i1 + 1u]; let a2 = corners[i2 + 1u];
    let p = o + d * met.t; var ng = unit3(turn * cross(p1 - p0, p2 - p0)); var ns = turn * (unfolded(a0.x) * w.x + unfolded(a1.x) * w.y + unfolded(a2.x) * w.z);
    if (m.bump > 0.0) { let own = p0 * w.x + p1 * w.y + p2 * w.z; ns = unit3(ns) + (sn_noise3(own * m.fine, 5u) + sn_noise3(own * (m.fine * 3.1), 9u) * 0.6) * m.bump; }
    var n = unit3(ns); let outer = dot(ng, d) < 0.0; if (!outer) { n = -n; ng = -ng; }
    if (dot(n, d) > -0.02) { n = unit3(n - d * (dot(n, d) + 0.02)); }
    let cs = max(-dot(n, d), 0.02); let eps = 1e-3 * size;
    if (m.kind == 1u || m.kind == 3u) {
      let r = select(1.0 / m.ior, m.ior, outer);
      if (chance() < fresnel(cs, r)) { d += n * (2.0 * cs); if (dot(d, ng) < 0.0) { d = unit3(d - ng * (2.0 * dot(d, ng))); } o = p + ng * eps; }
      else {
        let e = 1.0 / r; d = unit3(d * e + n * (e * cs - sqrt(max(1.0 - e * e * (1.0 - cs * cs), 0.0)))); o = p - ng * eps;
        if (outer) { nest[depth & 7] = inside; depth = min(depth + 1, 7); inside = i32(name); }
        else { depth = max(depth - 1, 0); inside = select(-1, nest[depth & 7], depth > 0 || nest[0] < 0); }
      }
      continue;
    }
    let wear = bitcast<f32>(a0.y) * w.x + bitcast<f32>(a1.y) * w.y + bitcast<f32>(a2.y) * w.z; let share = vec2f(unpack2x16unorm(a0.z)) * w.x + unpack2x16unorm(a1.z) * w.y + unpack2x16unorm(a2.z) * w.z; let drive = share.x;
    if (cells.mode == 1u) { L += T * (cells.heat * (1.0 - (m.R0 + (1.0 - m.R0) * pow(1.0 - cs, 5.0)))); }
    if (cells.mode == 2u) { if (outer) { L += T * (cells.line * drive * (1.0 + cs) * (1.0 + cs) * 0.4); } L += T * cells.heat; }
    let al = clamp(m.rough + m.vary * wear - 0.5 * m.rough * drive, 0.04, 0.9); let a4 = al * al; let u1 = chance(); let u2 = chance();
    let ct = sqrt((1.0 - u1) / (1.0 + (a4 - 1.0) * u1)); let st = sqrt(max(1.0 - ct * ct, 0.0)); let ph = PI2 * u2; let x = sides(n);
    let mm = unit3(x.a * (st * cos(ph)) + x.b * (st * sin(ph)) + n * ct); let cm = max(-dot(mm, d), 0.0); let Fr = m.R0 + (1.0 - m.R0) * pow(max(1.0 - cm, 0.0), 5.0) * (1.0 - 0.6 * al);
    let body = m.kind == 2u; let through = select(m.through * share.y * exp(-0.4 / cs) * 1.4, 0.0, body); let lum = select(0.0, max(m.white.x, max(m.white.y, m.white.z)) * (1.0 - Fr), body);
    let all = Fr + through * (1.0 - Fr) + lum; let pr = Fr / all; let pt = through * (1.0 - Fr) / all; let zz = chance();
    if (k > 3u) { let q = min(1.0, all * 2.0 + 0.1); if (chance() > q) { break; } T /= q; }
    if (zz < pr) {
      var r = d + mm * (2.0 * cm); var back = 1.0;
      if (dot(r, ng) <= 0.0) { r -= ng * (2.001 * dot(r, ng)); back = select(Fr, 1.0, body); }   // light thrown into the rough surface comes out after one more bounce
      T *= all * back; o = p + ng * eps; d = unit3(r);
    } else if (zz < pr + pt) { T *= vec3f(1.05, 1.0, 0.92) * all; o = p - ng * eps; }
    else {
      let side = select(1.0, -1.0, chance() < m.through * 0.5); d = unit3(n * (side * 1.001) + henyey(n, 0.0));
      if (dot(d, ng) * side < 0.0) { break; }
      T *= m.white * (all / max(lum, 1e-6)) * (1.0 - Fr); o = p + ng * (side * eps);
    }
  }
  let most = max(L.x, max(L.y, L.z));
  if (!(most < 1e9)) { return vec3f(0.0); }
  return L * min(1.0, 30.0 / max(most, 1e-9));
}
// #cells end
@compute @workgroup_size(8, 8) fn cells_light(@builtin(global_invocation_id) id: vec3u) {
  let at = id.xy * cells.block + vec2u(0u, cells.first_row);
  if (any(at >= cells.size)) { return; }
  sum[at.y * cells.size.x + at.x] += vec4f(path(at), 1.0);
}
@compute @workgroup_size(8, 8) fn cells_show(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= cells.size)) { return; }
  var s = sum[id.y * cells.size.x + id.x];
  if (s.w == 0.0) { let c = id.xy / 4u * 4u; s = sum[c.y * cells.size.x + c.x]; }
  let l = min(s.rgb / max(s.w, 1.0), vec3f(6e4));
  textureStore(shown, id.xy, vec4u(pack2x16float(l.rg), pack2x16float(vec2f(l.b, select(0.0, 1.0, s.w > 0.0))), 0u, 0u));
}
