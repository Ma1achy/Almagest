// Single pieces of a ring, traced: shape.rs and light.rs of cloud/rings-ice-2 (src/ice/core), line by line. Metres, on the ring's own axes there: x outward, y along the orbit, z to the
// pole, from the place under the eye. The pieces, the tree over them and the shapes of those seen as more than a ball are the core's (src/ice/core.ts).
const ICE_PIECE = 12u;
const ICE_NODE = 8u;
const ICE_SHAPE = 80u;
struct IceLamp { way: vec4f, light: vec4f, bare: vec4f }   // toward it, its angular radius; its light here; the same out of the planet's shadow
struct Icy {
  outward: vec3f, ring: u32,         // the axes in the view; which of the flat rings they belong to
  along: vec3f, nodes: u32,      // nodes of the tree, 0: nothing is near
  up: vec3f, ropes_n: u32,       // places along a side of the map of its ropes, 0: it has none
  eye: vec3f, far: f32,          // the eye from the place that the pieces are told from, m; how far they are drawn
  first: u32, tree: u32, shapes: u32, small: u32,     // first words of the pieces, of the tree, of the shapes, of the shares too small to draw
  ropes: u32, lamps: u32, eta: f32, gain: f32,        // of the map; stars; a piece's outline over its ball's; what brings the pieces to the sheet's light far off
  drawn: f32, depth: f32, fill: f32, rope: f32,       // depth laid as pieces, the ring's here with what its ropes ask for, that over the bare one; from rope to rope, m
  ropes_wide: f32, pad0: f32, pad1: f32, pad2: f32,   // side of the map, m
  stuff: vec4f, creep: vec4f,    // colour of a piece, its unevenness; how far light creeps in it, m, and how much a thin edge lets through
  planet: vec4f, cloud: vec4f, night: vec4f,          // how far its middle is, its radius, m; its colour; light of its night side, share of light that goes on after three bounces
  lit: vec4f, dark: vec4f,       // light of the ring's two faces over that of its star
  crowds: array<vec4f, 6>, lamp: array<IceLamp, 2>,
}
var<private> icy: Icy;
// Its words stand in the open list of the air's buffer (air-buffer.ts), for the trace has no buffer left; the numbers above count from the list's beginning.
fn ice_w(i: u32) -> u32 { return air.store[i]; }
fn ice_f(i: u32) -> f32 { return bitcast<f32>(ice_w(i)); }
fn ice_v(i: u32) -> vec4f { return vec4f(ice_f(i), ice_f(i + 1u), ice_f(i + 2u), ice_f(i + 3u)); }

fn ice_h3(p: vec3i, s: u32) -> u32 {
  let k = bitcast<vec3u>(p) * vec3u(0x8da6b343u, 0xd8163841u, 0xcb1ab31fu);
  var h = k.x ^ k.y ^ k.z ^ (s * 0x9e3779b1u);
  h = (h ^ (h >> 16u)) * 0x7feb352du;
  h = (h ^ (h >> 15u)) * 0x846ca68bu;
  return h ^ (h >> 16u);
}
fn ice_f01(h: u32) -> f32 { return f32(h >> 8u) / 16777216.0; }
fn ice_noise(p: vec3f, s: u32) -> f32 {
  let i = vec3i(floor(p));
  let f = p - floor(p);
  let e = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var o = 0.0;
  for (var c = 0u; c < 8u; c++) {
    let at = vec3u(c & 1u, (c >> 1u) & 1u, c >> 2u);
    let h = ice_h3(i + vec3i(at), s);
    let g = (vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) - 511.5) / 511.5;
    let w = mix(1.0 - e, e, vec3f(at));
    o += w.x * w.y * w.z * dot(g, f - vec3f(at));
  }
  return 1.35 * o;
}
// Balls of random size, one in a cell: how far to the nearest skin, in cells. Real hollows are left between them.
fn ice_grains(p: vec3f, s: u32) -> f32 {
  let i = vec3i(floor(p - 0.5));
  var m = 9.0;
  for (var q = 0u; q < 8u; q++) {
    let a = i + vec3i(vec3u(q & 1u, (q >> 1u) & 1u, q >> 2u));
    let h = ice_h3(a, s);
    let h2 = (h * 0x2c1b3c6du) ^ (h >> 13u);
    let e = p - vec3f(a) - 0.5 - 0.6 * (vec3f(ice_f01(h), ice_f01(h2), ice_f01(h2 * 0x297a2d39u)) - 0.5);
    m = min(m, length(e) - 0.34 - 0.34 * ice_f01(h2 * 0x1b56c4e9u));
  }
  return m;
}
fn ice_smax(a: f32, b: f32, k: f32) -> f32 { let h = max(k - abs(a - b), 0.0); return max(a, b) + h * h * 0.25 / k; }

// Distance to the skin of a shape in its unit ball, and how fresh the face there is. o: its first word; oct: layers of roughness (0: enough to touch).
fn ice_at(o: u32, p0: vec3f, oct: i32) -> vec2f {
  let faces = ice_w(o + 64u);
  let scars = ice_w(o + 65u);
  let fresh = ice_w(o + 66u);
  let s = ice_w(o + 67u);
  let ax = vec3f(1.0, ice_f(o + 68u), ice_f(o + 69u));
  let round_ = ice_f(o + 70u);
  let off = vec3f(ice_f(o + 72u), ice_f(o + 73u), ice_f(o + 74u));
  let wear = ice_f(o + 76u);
  let frost = ice_f(o + 77u);
  let warp = ice_f(o + 79u);
  let q = p0 * 1.35 + off;
  let wa = ice_noise(q, s);
  let wb = ice_noise(vec3f(q.y + 7.7, q.z - 3.1, q.x + 1.9), s ^ 5u);
  let p = (p0 + warp * vec3f(wa, wb, -wa)) / ax;
  var d = -9.0;
  var mf = -9.0;
  var mn = -9.0;
  for (var i = 0u; i < faces; i++) {
    let a = ice_v(o + 4u * i);
    let e = dot(a.xyz, p) - a.w;
    if (((fresh >> i) & 1u) == 1u) { mf = max(mf, e); } else { mn = max(mn, e); }
    d = ice_smax(d, e, round_);
  }
  // Corners knocked off, before the roughness goes on: no trace of the ball is left.
  d = ice_smax(d, length(p) - 1.0, 0.16) * ax.z;
  for (var i = 0u; i < scars; i++) {
    let c = ice_v(o + 48u + 4u * i);
    let z = 1.0 + 0.8 * wa;
    let e = p0 - c.xyz + vec3f(0.22 * wb, -0.22 * wa, 0.2 * wb);
    let h = sqrt(e.x * e.x * z + e.y * e.y + e.z * e.z / z) - c.w;
    if (wear < 0.45) { mf = max(mf, -h); } else { mn = max(mn, -h); }
    d = ice_smax(d, -h, 0.02 + 0.25 * round_);
  }
  let f = clamp(0.5 + (mf - mn) / 0.07, 0.0, 1.0);
  // Still far: the roughness cannot reach here.
  if (oct > 0 && d > 0.30) { return vec2f(d - 0.22, f); }
  let grain = ice_f(o + 75u);
  if (oct > 0) {
    // Broken skin: each finer layer .57 as high; the two coarsest are ridged, with rounded crests, so it steps and splinters.
    var top = 0.0;
    if (oct > 2 && frost > 0.03) { top = 1.4 * grain; }
    var a = ice_f(o + 71u) * (1.0 - 0.2 * f);
    var fr = 2.3;
    var sum = 0.0;
    for (var l = 0; l < min(oct, 9); l++) {
      let n = ice_noise(p0 * fr + off.yzx, s + u32(l) * 31u + 9u);
      if (l < 2) { sum += a * (0.62 - 1.45 * sqrt(n * n + 0.022) * (1.0 - 0.45 * wear) + 0.45 * wear * (n * 0.8 - 0.1)); } else { sum += a * 0.95 * n; }
      a *= 0.57;
      fr *= 2.03;
      let rest = 2.1 * a;
      // The finer layers cannot reach this far: stop here.
      if (d + 0.8 * sum > 2.2 * rest + top) { return vec2f(d + 0.8 * sum - rest - top, f); }
    }
    d += 0.8 * sum;
  }
  // Grains lying on it, thickest where it was left alone; two sizes, touching, open between.
  if (oct > 2 && frost > 0.03 && d < 2.4 * grain && d > -2.0 * grain) {
    let c = 0.5 + 0.62 * ice_noise(q * 1.7, s ^ 91u) + 0.35 * ice_noise(q * 4.6, s ^ 17u);
    let cover = clamp((frost * 1.5 - c) * 2.6, 0.0, 1.0) * (1.0 - 0.88 * f);
    if (cover > 0.01) {
      var sk = d;
      for (var k = 0u; k < 2u; k++) {
        let z = grain * select(0.43, 1.0, k == 0u);
        let b = ice_grains(p0 / z + off.zxy, s ^ (40u + k)) * z;
        sk = min(sk, max(b, d - 1.25 * z * cover - 0.1 * z));
        if (oct < 4) { break; }
      }
      d = sk;
    }
  }
  return vec2f(max(d, length(p0) - 1.0), f);
}

fn ice_turn(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.yzw, v); return v + q.x * t + cross(q.yzw, t); }
fn ice_back(q: vec4f, v: vec3f) -> vec3f { return ice_turn(vec4f(q.x, -q.yzw), v); }
// Walks a ray inside the unit ball to the skin.
fn ice_march(sh: u32, o: vec3f, d: vec3f, t0: f32, t1: f32, oct: i32, fine: f32) -> f32 {
  var t = t0;
  for (var i = 0; i < 70; i++) {
    let g = ice_at(sh, o + t * d, oct).x;
    if (g < fine) { return t; }
    t += max(0.70 * g, fine);
    if (t > t1) { return 1e30; }
  }
  return t;
}
fn ice_octs(big: f32) -> i32 { if (big < 3.0) { return 0; } return clamp(i32(floor(log2(big / 1.7))), 1, 9); }
fn ice_slab(n: u32, o: vec3f, i: vec3f, tm: f32) -> f32 {
  let x = (vec3f(ice_f(n), ice_f(n + 1u), ice_f(n + 2u)) - o) * i;
  let y = (vec3f(ice_f(n + 4u), ice_f(n + 5u), ice_f(n + 6u)) - o) * i;
  let a = max(max(min(x.x, y.x), min(x.y, y.y)), max(min(x.z, y.z), 0.0));
  let b = min(min(max(x.x, y.x), max(x.y, y.y)), min(max(x.z, y.z), tm));
  return select(1e30, a, a <= b);
}
struct IceHit { t: f32, b: u32 }
const ICE_NONE = 0xffffffffu;
// The first piece on a ray. foot0, pix: a pixel's width at its start and how it grows; most: layers of roughness at most; skip: a piece it goes through; any: one is enough.
fn ice_trace(o: vec3f, d: vec3f, tmax: f32, foot0: f32, pix: f32, most: i32, skip: u32, any: bool) -> IceHit {
  var best = IceHit(tmax, ICE_NONE);
  if (icy.nodes == 0u) { return best; }
  let inv = 1.0 / select(d, vec3f(1e-12), abs(d) < vec3f(1e-12));
  var at: array<u32, 48>;
  var far: array<f32, 48>;
  var n = 1;
  at[0] = 0u;
  far[0] = ice_slab(icy.tree, o, inv, tmax);
  while (n > 0) {
    n--;
    if (far[n] >= best.t) { continue; }
    let nd = icy.tree + ICE_NODE * at[n];
    let first = ice_w(nd + 3u);
    let count = ice_w(nd + 7u);
    if (count > 0u) {
      for (var q = first; q < first + count; q++) {
        if (q == skip) { continue; }
        let p = icy.first + ICE_PIECE * q;
        let c = ice_v(p);
        let e = o - c.xyz;
        let h = dot(e, d);
        let cc = e - h * d;
        let dd = c.w * c.w - dot(cc, cc);
        if (dd <= 0.0) { continue; }
        let s = sqrt(dd);
        let t0 = -h - s;
        let t1 = s - h;
        if (t1 <= 0.0 || t0 >= best.t) { continue; }
        let big = c.w / max(foot0 + pix * max(t0, 0.0), 1e-6);
        let sh = ice_w(p + 10u);
        if (big < 1.6 || sh == ICE_NONE) {
          let w = c.w * c.w * icy.eta - dot(cc, cc);
          if (w <= 0.0) { continue; }
          let t = -h - sqrt(w);
          if (t > 0.0 && t < best.t) { best = IceHit(t, q); if (any) { return best; } }
          continue;
        }
        let turn = ice_v(p + 4u);
        let t = ice_march(icy.shapes + ICE_SHAPE * sh, ice_back(turn, e / c.w), ice_back(turn, d), max(t0, 0.0) / c.w, t1 / c.w, min(ice_octs(big), most), clamp(0.4 / big, 0.0004, 0.02)) * c.w;
        if (t < best.t) { best = IceHit(t, q); if (any) { return best; } }
      }
      continue;
    }
    let ta = ice_slab(icy.tree + ICE_NODE * first, o, inv, best.t);
    let tb = ice_slab(icy.tree + ICE_NODE * (first + 1u), o, inv, best.t);
    let near = ta < tb;
    let x = max(ta, tb);
    let y = min(ta, tb);
    if (x < 1e29 && n < 47) { at[n] = first + select(0u, 1u, near); far[n] = x; n++; }
    if (y < 1e29 && n < 47) { at[n] = first + select(1u, 0u, near); far[n] = y; n++; }
  }
  return best;
}

// ---- light. One: a white matt card square to the first star.
var<private> ice_seed: u32;
fn ice_rand() -> f32 {
  ice_seed = ice_seed * 747796405u + 2891336453u;
  let w = ((ice_seed >> ((ice_seed >> 28u) + 4u)) ^ ice_seed) * 277803737u;
  return f32(((w >> 22u) ^ w) >> 8u) / 16777216.0;
}
struct IceBasis { u: vec3f, w: vec3f }
fn ice_basis(n: vec3f) -> IceBasis {
  let s = select(-1.0, 1.0, n.z >= 0.0);
  let a = -1.0 / (s + n.z);
  let b = n.x * n.y * a;
  return IceBasis(vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3f(b, s + n.y * n.y * a, -n.y));
}
// The planet as the pieces see it, a sunlit ball of cloud; else the ring round them, on its lit face or its dark one.
fn ice_sky(o: vec3f, d: vec3f) -> vec3f {
  let e = (o + vec3f(icy.planet.x, 0.0, 0.0)) / icy.planet.y;
  let b = dot(e, d);
  let dd = b * b - (dot(e, e) - 1.0);
  if (b < 0.0 && dd > 0.0) {
    let n = e + (-b - sqrt(dd)) * d;
    var sum = icy.night.rgb;
    for (var l = 0u; l < icy.lamps; l++) { sum += pow(max(dot(n, icy.lamp[l].way.xyz), 0.0), 0.85) * icy.lamp[l].bare.rgb * icy.cloud.rgb; }
    return sum;
  }
  if (abs(d.z) < 0.35 && d.z * o.z <= 0.0) {
    // The ring round us shares our shadow; 3 % for its far sunlit arcs.
    let c = select(icy.dark.rgb, icy.lit.rgb, icy.lamp[0].way.z * o.z >= 0.0);
    return c * (icy.lamp[0].light.rgb + 0.03 * icy.lamp[0].bare.rgb);
  }
  return vec3f(0.0);
}
struct IcePoint { p: vec3f, foot: f32, n: vec3f, big: f32, a: vec3f, fresh: f32, clear: f32, b: u32 }
fn ice_point(o: vec3f, d: vec3f, h: IceHit, foot0: f32, pix: f32, most: i32) -> IcePoint {
  let at = icy.first + ICE_PIECE * h.b;
  let c = ice_v(at);
  let turn = ice_v(at + 4u);
  let id = ice_w(at + 8u);
  let sh = ice_w(at + 10u);
  var o_ = IcePoint(o + h.t * d, foot0 + pix * h.t, vec3f(0.0), 0.0, icy.stuff.rgb, 0.0, 0.0, h.b);
  o_.big = c.w / max(o_.foot, 1e-6);
  let l0 = (o_.p - c.xyz) / c.w;
  // Unevenness from piece to piece.
  var dirt = 1.0 + icy.stuff.w * (2.6 * ice_f(at + 9u) - 1.2);
  var n = normalize(l0);
  if (o_.big > 1.6 && sh != ICE_NONE) {
    let s = icy.shapes + ICE_SHAPE * sh;
    let l = ice_back(turn, l0);
    let oc = min(ice_octs(o_.big), most);
    let e = max(0.6 / o_.big, 0.0015);
    let q0 = ice_at(s, l + e * vec3f(1.0, -1.0, -1.0), oc);
    let q1 = ice_at(s, l + e * vec3f(-1.0, -1.0, 1.0), oc);
    let q2 = ice_at(s, l + e * vec3f(-1.0, 1.0, -1.0), oc);
    let q3 = ice_at(s, l + e * vec3f(1.0, 1.0, 1.0), oc);
    let nl = normalize(vec3f(q0.x - q1.x - q2.x + q3.x, -q0.x - q1.x + q2.x + q3.x, -q0.x + q1.x - q2.x + q3.x));
    n = ice_turn(turn, nl);
    o_.fresh = 0.25 * (q0.y + q1.y + q2.y + q3.y);
    var pat = 0.0;
    var fr = 1.7;
    var am = 0.55;
    for (var z = 0u; z < min(u32(oc) + 2u, 8u); z++) { pat += am * ice_noise(l * fr + vec3f(3.0, 0.0, 0.0), id ^ z); am *= 0.72; fr *= 2.07; }
    dirt *= (1.0 + 0.75 * icy.stuff.w * pat) * (1.0 - 0.55 * o_.fresh);
    o_.clear = ice_f(s + 78u) * o_.fresh;
    if (o_.big > 12.0) { dirt *= 1.0 + 0.5 * icy.stuff.w * (1.0 - clamp(ice_at(s, l + 0.05 * nl, min(oc, 3)).x / 0.05, 0.0, 1.0)); }
  }
  let vv = -dot(n, d);
  if (vv < 0.03) { n = normalize(n - (0.03 - vv) * d); }
  o_.n = n;
  o_.a = min(pow(max(o_.a, vec3f(0.004)), vec3f(max(dirt, 0.08))), vec3f(0.97));
  return o_;
}
// Skin of fine grains: part matt, part a lobe back toward the star with the surge at none.
fn ice_skin(mu0: f32, mu: f32, ca: f32) -> f32 {
  let al = acos(clamp(ca, -1.0, 1.0));
  let far = 0.5 - 0.5 * ca;
  let near = 0.5 + 0.5 * ca;
  let ph = 0.62 + 2.2 * far * far * far + 0.95 * near * near + 0.35 * exp(-al / 0.008) + 0.18 * exp(-al / 0.09);
  return mu0 * (0.64 + 0.36 * ph / (mu0 + mu + 0.02));
}
// Light of the stars at a point toward -d. main: as the eye sees it, with the skin's shine and light that comes through thin edges.
fn ice_direct(pt: IcePoint, d: vec3f, main: bool) -> vec3f {
  var o = vec3f(0.0);
  let at = icy.first + ICE_PIECE * pt.b;
  let c = ice_v(at);
  let e = pt.p + pt.n * select(max(0.7 * pt.foot, 0.03 * c.w), 0.9 * max(pt.foot, 1e-4), main);
  for (var l = 0u; l < icy.lamps; l++) {
    let lamp = icy.lamp[l];
    if (all(lamp.light.rgb <= vec3f(0.0))) { continue; }
    let b = ice_basis(lamp.way.xyz);
    let q = sqrt(ice_rand()) * lamp.way.w;
    let a = 6.2831853 * ice_rand();
    let sd = normalize(lamp.way.xyz + q * (cos(a) * b.u + sin(a) * b.w));
    let mu0 = dot(pt.n, sd);
    let mu = -dot(pt.n, d);
    let ca = -dot(d, sd);
    var seen = false;
    if (mu0 > 0.0) {
      let h = ice_trace(e, sd, 900.0, select(max(pt.foot, 0.03), pt.foot, main), select(0.02, 0.0015, main), select(1, 9, main), ICE_NONE, true);
      if (h.b == ICE_NONE) {
        seen = true;
        o += lamp.light.rgb * pt.a * ice_skin(mu0, mu, ca) * (1.0 - 0.55 * pt.clear) * vec3f(1.0 - 0.10 * pt.clear, 1.0, 1.0);
        if (pt.fresh > 0.02 && main) {
          let nh = max(dot(pt.n, normalize(sd - d)), 0.0);
          let a2 = 0.00065536;     // .16 to the fourth
          let dn = nh * nh * (a2 - 1.0) + 1.0;
          o += lamp.light.rgb * min(a2 / (dn * dn) * 0.25 / (max(mu, 0.1) + 0.1) * (0.018 + 0.294 * pow(1.0 - clamp(ca, 0.0, 1.0), 5.0)) * (0.15 + pt.clear) * pt.fresh, 4.0);
        }
      }
    }
    let sh = ice_w(at + 10u);
    if (!seen && main && pt.foot < 1.5 * icy.creep.x && icy.creep.w > 0.0 && sh != ICE_NONE) {
      // Light that went in on the far side: through edges, thin fins and small crumbs. Against the smooth body, so a pit in the skin is not taken for its far side.
      let turn = ice_v(at + 4u);
      let ls = ice_back(turn, sd);
      let el = icy.creep.x / c.w;
      let from_ = ice_back(turn, (pt.p - c.xyz) / c.w) - 0.25 * el * ice_back(turn, pt.n);
      var t = 0.0;
      var st = 0.3 * el;
      var was = false;
      var past = false;
      for (var i = 0; i < 12; i++) {
        let v = ice_at(icy.shapes + ICE_SHAPE * sh, from_ + t * ls, 0).x;
        if (v < 0.0) { was = true; } else if (was) { past = true; break; }
        t += st;
        st *= 1.25;
        if (t > 5.0 * el) { break; }
      }
      if (past && ice_trace(pt.p + sd * (t * c.w + 0.03), sd, 900.0, pt.foot, 0.0, 2, pt.b, true).b == ICE_NONE) { o += lamp.light.rgb * icy.creep.w * (1.0 + pt.clear) * exp(-t * c.w / icy.creep.xyz) * pt.a; }
    }
  }
  return o;
}
// Light that comes to a point from its neighbours, the planet and the ring itself: three bounces.
fn ice_round(pt: IcePoint) -> vec3f {
  var id = vec3f(0.0);
  var thr = vec3f(1.0);
  var p = pt;
  for (var q = 0; q < 3; q++) {
    let b = ice_basis(p.n);
    let a = 6.2831853 * ice_rand();
    let r2 = ice_rand();
    let e = normalize(sqrt(r2) * (cos(a) * b.u + sin(a) * b.w) + sqrt(1.0 - r2) * p.n);
    // The coarser skin that a bounce sees must lie below its start.
    let o = p.p + p.n * max(0.8 * p.foot, select(1e-4, 0.028 * ice_f(icy.first + ICE_PIECE * p.b + 3u), p.big > 1.6));
    let f0 = max(p.foot, 0.006);
    let h = ice_trace(o, e, 300.0, f0, 0.02, 3, ICE_NONE, false);
    if (h.b == ICE_NONE) { return id + thr * ice_sky(o, e); }
    p = ice_point(o, e, h, f0, 0.02, 1);
    id += thr * ice_direct(p, e, false);
    thr *= p.a;
  }
  return id + thr * 0.5 * icy.night.w * (icy.lit.rgb + icy.dark.rgb) * icy.lamp[0].light.rgb;
}

// ---- the whole ring close by: rings_render. The sheet (the ring's own rows) stands for every piece too small to draw, and thins as the pieces grow.
fn ice_law(t: f32, mu: f32, m0: f32, same: bool) -> f32 {
  if (same) { return m0 / (mu + m0) * (1.0 - exp(-t * (1.0 / mu + 1.0 / m0))); }
  let x = t * (1.0 / m0 - 1.0 / mu);
  var part = 1.0;
  if (abs(x) >= 1e-3) { part = (1.0 - exp(min(-x, 80.0))) / x; }
  return t / mu * exp(-min(t / mu, 80.0)) * part;
}
fn ice_bright(t: f32, mu: f32, m0: f32, same: bool) -> f32 { return ice_law(t, mu, m0, same) / max(1.0 - exp(-max(t / mu, 1e-5)), 1e-6); }
fn ice_small(d: f32) -> f32 { let u = min(log(max(d, 1.0)) / 2.302585 * 20.0, 158.9); let i = u32(u); return mix(ice_f(icy.small + i), ice_f(icy.small + i + 1u), fract(u)); }
// Crowding of the ropes at a place on the plane, from a map round the eye.
fn ice_crowd(p: vec2f) -> f32 {
  let n = icy.ropes_n;
  let g = clamp(p / icy.ropes_wide * f32(n) + 0.5 * f32(n) - 0.5, vec2f(0.0), vec2f(f32(n) - 1.001));
  let i = vec2u(g);
  let f = g - vec2f(i);
  let a = icy.ropes + i.y * n + i.x;
  return mix(mix(ice_f(a), ice_f(a + 1u), f.x), mix(ice_f(a + n), ice_f(a + n + 1u), f.x), f.y);
}
struct IceSeen { light: vec3f, pass_on: f32, t: f32 }
// eye: metres over the plane; d: the ray, on the ring's axes there; sheet: light of the rows alone, through: what they pass.
fn ice_ray(eye: vec3f, d: vec3f, pix: f32, sheet: vec3f, through: f32) -> IceSeen {
  var tp = 1e30;
  if (d.z * eye.z < 0.0) { tp = -eye.z / d.z; }
  let hit = ice_trace(eye, d, icy.far, 0.0, pix, 9, ICE_NONE, false);
  let on = hit.b != ICE_NONE;
  let sun = icy.lamp[0].way;
  let m0 = max(abs(sun.z), 0.01);
  let same = sun.z * eye.z > 0.0;
  let mu = max(abs(d.z), 0.008);
  var ls = vec3f(0.0);
  var ts = 1.0;
  if (tp < 1e29 && (!on || hit.t > tp)) {
    let fp = min(icy.drawn / icy.depth, 1.0);
    let sq = ice_small(tp);
    let q = 1.0 - (1.0 - sq) * fp;
    var depth = icy.depth;
    if (through > 1e-6) { depth = -mu * log(through) * icy.fill; }
    if (q > 0.0 && depth > 0.0) {
      var dd = 1.0;
      var fade = 0.0;
      if (icy.ropes_n > 0u) {
        let foot = sqrt(pix * tp / max(mu, 0.05) * pix * tp);
        fade = clamp(1.7 - foot / (0.30 * icy.rope), 0.0, 1.0);
        let at = eye.xy + d.xy * tp;
        if (all(abs(at) < vec2f(0.5 * icy.ropes_wide))) { dd = 1.0 + (ice_crowd(at) - 1.0) * fade; } else { fade = 0.0; }
      }
      var mean = 0.0;
      for (var z = 0u; z < 24u; z++) { mean += ice_law(depth * max(1.0 + (icy.crowds[z / 4u][z % 4u] - 1.0) * fade, 0.0), mu, m0, same) / 24.0; }
      ts = exp(-depth * q * dd / mu);
      // What lies under the drawn layers is mostly in their shadow.
      ls = sheet * ice_bright(depth * dd, mu, m0, same) * (1.0 - ts) / max(mean, 1e-9) * (1.0 - 0.94 * min(2.2 * (1.0 - fp), 1.0) * (1.0 - sq));
    }
  }
  if (!on) { return IceSeen(ls, ts, min(tp, 1e30)); }
  let pt = ice_point(eye, d, hit, 0.0, pix, 9);
  // One number closes the gap between the pieces' own light and the sheet's, far off.
  let u = clamp(log(hit.t / 250.0) / 2.3, 0.0, 1.0);
  var f = ts * (1.0 + (icy.gain - 1.0) * u * u * (3.0 - 2.0 * u));
  // The unseen small ones shade the drawn pieces: with the sheet's share above, the mean over many rays is the whole layer's, at any depth and slant.
  let q = ice_small(hit.t);
  if (q > 0.001) { f *= ice_bright(icy.drawn, mu, m0, same) / max(ice_bright(icy.drawn * max(1.0 - q, 0.02), mu, m0, same), 1e-9); }
  return IceSeen(ls + f * (ice_direct(pt, d, true) + pt.a * ice_round(pt)), 0.0, hit.t);
}
const ICE_RAYS = 4u;
// Among the hits of the flat rings: the ring that the eye is near to, as pieces.
fn ice_meet(p: vec2f, id: vec2u) {
  icy = rings.ice;
  if (icy.nodes == 0u) { return; }
  var sheet = RingHit(0.0, vec3f(0.0), 1.0);
  if (icy.ring < rings.count) { sheet = ring_hits[icy.ring]; if (sheet.t <= 0.0) { sheet.pass_on = 1.0; } }
  let to = mat3x3f(vec3f(icy.outward.x, icy.along.x, icy.up.x), vec3f(icy.outward.y, icy.along.y, icy.up.y), vec3f(icy.outward.z, icy.along.z, icy.up.z));
  ice_seed = (id.x * 1973u + id.y * 9277u) * 26699u + 1u;
  var light = vec3f(0.0);
  var open = 0.0;
  var t = 1e30;
  for (var k = 0u; k < ICE_RAYS; k++) {
    let q = (p + (vec2f(f32(k % 2u), f32(k / 2u)) + vec2f(ice_rand(), ice_rand()) - 1.0) * 0.5 / view.focal);
    let s = ice_ray(icy.eye.xyz, to * normalize(vec3f(q, -1.0)), 1.0 / view.focal, sheet.light, sheet.pass_on);
    light += s.light / f32(ICE_RAYS);
    open += s.pass_on / f32(ICE_RAYS);
    t = min(t, s.t);
  }
  if (t > 1e29) { return; }
  if (icy.ring < rings.count && sheet.t > 0.0) { ring_hits[icy.ring] = RingHit(sheet.t, light, open); return; }
  if (ring_many < RING_HITS) { ring_hits[ring_many] = RingHit(t * 1e-3, light, open); ring_many += 1u; rings_left += 1u; }
}
