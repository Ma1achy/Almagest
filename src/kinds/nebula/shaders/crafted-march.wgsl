// Crafted gas and small young-star bodies in the march. hii-march.wgsl calls the crf_ functions marked [hook]; a region
// without a block (row 6 x = 0) costs one comparison. Physics: makers/galaxy/physics/nebular/crafted-front.ts and young.ts;
// CPU twin: tools/nebular/craft/march.ts.
const CRF_SKIN: f32 = 0.12;
const CRF_SOURCE_PC: f32 = 1.0;
const CRF_SCATTERED: f32 = 0.12;
const CRF_HELD: u32 = 6u;

struct CrfKnot { a: f32, b: f32, rho: f32, c: f32, r: f32 }
struct CrfActive { at: u32, ids: u32, held: bool, knot: CrfKnot, glows: u32, next: u32 }
struct CrfBody { t: f32, h: f32, l: f32, dust: f32 }
var<private> crf_at: array<CrfActive, 12>;
var<private> crf_body: array<CrfBody, 72>;      // CRF_HELD a region, in order along the ray

fn crf_block(row: u32) -> u32 { return u32(vt_tables[row + HII_CRAFT].x); }

// ------------------------------------------------------------ small bodies (young.ts youngAt, youngRay)
fn crf_noise(seed: f32, k: f32) -> f32 {
  var p = fract((k + 1.0 + 57.0 * seed) * 0.1031);
  p *= p + 33.33;
  return fract(p * 2.0 * p);
}
fn crf_drop(seed: f32, shape: f32, p: vec3f) -> vec3f {
  let rho = length(p.yz);
  let ahead = p.x >= 0.0;
  let wide = max(select(pow(max(1.0 + p.x / shape, 0.0), 0.75), 1.0, ahead), 0.02);
  let l = length(p);
  let d = select((rho - wide) * min(1.0, 0.4 + wide), l - 1.0, ahead);
  let lit = select(0.14 * exp(p.x / (0.55 * shape)), 0.14 + 0.86 * p.x / max(l, 1e-6), ahead) * smoothstep(-1.02 * shape, -0.8 * shape, p.x);
  let a = 6.2832 * seed;
  let t = cos(1.1 * a);
  let c = sqrt(max(1.0 - t * t, 0.0));
  let h = dot(p, vec3f(c * cos(a), c * sin(a), t));
  let q = sqrt(max(l * l - h * h, 0.0));
  let v = h / (0.03 + 0.12 * q);
  return vec3f(lit * exp(select(d / 0.1, -d / 0.16, d > 0.0)), 0.6 * lit * exp(-abs(d) / 0.1), 30.0 * exp(-min(pow(q / 0.42, 6.0) + v * v, 60.0)));
}
fn crf_jet(seed: f32, shape: f32, p: vec3f) -> vec3f {
  let ahead = p.x >= 0.0;
  let u = abs(p.x) / select(0.5 + 0.5 * crf_noise(seed, 41.0), 1.0, ahead);
  let side = select(0.06 + 0.7 * crf_noise(seed, 40.0), 1.0, ahead);
  let g = seed + select(0.37, 0.0, ahead);
  let y = p.y - (0.035 * u * sin(5.0 * u + 6.28 * seed) + 0.16 * (crf_noise(seed, 42.0) - 0.5) * u * u) * sign(p.x);
  let r2 = y * y + p.z * p.z;
  let w = 0.006 + shape * u;
  var e = 0.5 * exp(-min(r2 / (w * w), 60.0) - 2.6 * u) * smoothstep(0.015, 0.05, u) * (1.0 - smoothstep(0.55, 0.72, u));
  for (var k = 0.0; k < 7.0; k += 1.0) {
    let n = crf_noise(g, k);
    let knot = 0.07 + 0.085 * (k + 0.75 * n);
    let b = u - knot + r2 / (1.6 * w);
    let v = b / select(0.02 + 0.02 * n, 0.006, b > 0.0);
    e += (0.4 + 1.4 * crf_noise(g, k + 10.0)) * exp(-min(v * v + r2 / (2.2 * w * w), 60.0) - 1.2 * knot);
  }
  var bow = 0.0;
  let ragged = 0.55 + 0.45 * sin(3.1 * atan2(p.z, y + 1e-9) + 60.0 * sqrt(r2) + 40.0 * g);
  for (var k = 0.0; k < 2.0; k += 1.0) {
    let last = k > 0.0;
    let nose = select(0.66 + 0.08 * crf_noise(g, 20.0), 0.98, last);
    let c = select(0.03, 0.055, last) * (0.8 + 0.5 * crf_noise(g, 21.0 + k));
    let b = u - (nose - r2 / (2.0 * c));
    let v = b / 0.004;
    bow += select(0.5, 0.75, last) * exp(select(max(b / (0.007 + 0.05 * sqrt(r2)), -60.0), -min(v * v, 60.0), b > 0.0) - min(r2 / (3.2 * c * c), 60.0)) * ragged;
  }
  return vec3f(side * (0.55 * e + bow), side * (e + 0.6 * bow), 0.0);
}
fn crf_bubble(seed: f32, shape: f32, p: vec3f) -> vec3f {
  let l = length(p);
  let mu = select(0.0, p.x / l, l > 0.0);
  let d = l - (1.0 + 0.18 * shape * mu + 0.07 * sin(3.1 * p.y + 2.0 * p.z + 9.0 * seed) + 0.05 * sin(5.3 * p.z - 4.1 * p.x + 17.0 * seed));
  let thick = 0.035 + 0.02 * (1.0 - mu);
  let e = (0.12 + 0.88 * smoothstep(-0.9, 0.7, mu)) * (0.55 + 0.45 * sin(2.7 * p.x + 3.3 * p.y - 2.1 * p.z + 11.0 * seed)) * exp(select(d / thick, -d / (0.35 * thick), d > 0.0));
  return vec3f(e, 0.25 * e * exp(min(d, 0.0) / (0.4 * thick)), 0.0);
}
// Rows: place (pc from the star), size | axis, kind | light over its unit sum, number, shape, first pixel size it shows at.
fn crf_small(at: u32, k: u32, o: vec3f, v: vec3f, px: f32, slot: u32, lo: f32, hi: f32) {
  let r0 = vt_tables[at + CRF_BLOCK_BODIES + CRF_BODY_ROWS * k];
  let r2 = vt_tables[at + CRF_BLOCK_BODIES + CRF_BODY_ROWS * k + CRF_BODY_LOOK];
  let show = smoothstep(r2.w, 2.0 * r2.w, r0.w / max(px, 1e-9));
  if (show <= 0.0) { return; }
  let r1 = vt_tables[at + CRF_BLOCK_BODIES + CRF_BODY_ROWS * k + CRF_BODY_AXIS];
  let kind = u32(r1.w);
  let p = (o - r0.xyz) / r0.w;
  let tm = -dot(p, v);
  let n = p + tm * v;
  let reach = select(select(1.35, 1.12, kind == 1u), 1.1 * r2.z, kind == 0u);
  let h2 = reach * reach - dot(n, n);
  if (h2 <= 0.0) { return; }
  let e = r1.xyz;
  let f = normalize(select(vec3f(0.0, e.z, -e.y), vec3f(e.y, -e.x, 0.0), abs(e.z) < 0.9));
  let g = cross(e, f);
  let P = vec3f(dot(n, e), dot(n, f), dot(n, g));
  let D = vec3f(dot(v, e), dot(v, f), dot(v, g));
  var z = sqrt(h2);
  var a = -z;
  if (kind != 2u) {
    let rad = select(1.7, 0.2, kind == 1u);
    let A = dot(D.yz, D.yz);
    let B = dot(P.yz, D.yz);
    let q = B * B - A * (dot(P.yz, P.yz) - rad * rad);
    if (q <= 0.0) { return; }
    if (A > 1e-9) { a = max(a, (-B - sqrt(q)) / A); z = min(z, (-B + sqrt(q)) / A); }
    if (z <= a) { return; }
  }
  // It sits at one depth, so one span of the ray takes all of it.
  let depth = (tm + 0.5 * (a + z)) * r0.w;
  if (depth < lo || depth >= hi) { return; }
  let dt = (z - a) / 32.0;
  var h = 0.0;
  var l = 0.0;
  var dust = 0.0;
  for (var i = 0.0; i < 32.0; i += 1.0) {
    let q = P + (a + (i + 0.5) * dt) * D;
    var s = vec3f(0.0);
    if (kind == 0u) { s = crf_drop(r2.y, r2.z, q); } else if (kind == 1u) { s = crf_jet(r2.y, r2.z, q); } else { s = crf_bubble(r2.y, r2.z, q); }
    let through = exp(-dust);
    h += s.x * through;
    l += s.y * through;
    dust += s.z * dt;
  }
  let scale = show * r2.x * dt / (r0.w * r0.w);
  let body = CrfBody(depth, h * scale, l * scale, show * dust);
  let c = &crf_at[slot];
  if ((*c).glows >= CRF_HELD) { return; }
  var j = (*c).glows;
  while (j > 0u) {
    if (crf_body[slot * CRF_HELD + j - 1u].t <= body.t) { break; }
    crf_body[slot * CRF_HELD + j] = crf_body[slot * CRF_HELD + j - 1u];
    j -= 1u;
  }
  crf_body[slot * CRF_HELD + j] = body;
  (*c).glows += 1u;
}

// ------------------------------------------------------------ [hook] hii_begin: which pieces this ray can meet
// oc: ray origin from the star (pc); d: ray direction, pc per ray t. px: pixel (pc) where it passes;
// lo, hi: the span along the ray, pc.
fn crf_begin(slot: u32, row: u32, oc: vec3f, d: vec3f, px: f32, lo: f32, hi: f32) {
  let at = crf_block(row);
  crf_at[slot] = CrfActive(at, 0u, false, CrfKnot(0.0, 0.0, 0.0, 0.0, 0.0), 0u, 0u);
  if (at == 0u) { return; }
  let v = normalize(d);
  let head = vt_tables[at];
  var ids = 0u;
  for (var k = 0u; k < u32(head.x); k++) {
    let ball = vt_tables[at + CRF_BLOCK_PIECES + CRF_PIECE_ROWS * k];
    let to = ball.xyz - oc;
    let b = dot(to, v);
    if (dot(to, to) - b * b < ball.w * ball.w) { ids |= 1u << k; }
  }
  crf_at[slot].ids = ids;
  // The unresolved share of their light is a few thousandths of the region's.
  for (var k = 0u; k < u32(head.y); k++) { crf_small(at, k, oc, v, px, slot, lo, hi); }
}
// [hook] hii_limit: longest step (pc) from p that still follows a piece.
fn crf_limit(slot: u32, p: vec3f, px: f32) -> f32 {
  let c = &crf_at[slot];
  if ((*c).ids == 0u) { return 1e30; }
  let s = crf_density((*c).at, (*c).ids, p, px);
  let skin = select(1e30, 0.4 * abs((*c).knot.a - (*c).knot.r), (*c).held && (*c).knot.c > 0.0);
  return max(min(s.gap, skin), 1.2 * px);
}

fn crf_level(cell: vec4f, uv: vec2f, l: u32) -> vec4f {
  let n0 = u32(cell.z);
  var o = cell.xy;
  if (l > 0u) {
    o.x += f32(n0 + 2u);
    for (var i = 1u; i < l; i++) { o.y += f32((n0 >> i) + 2u); }
  }
  return textureSampleLevel(t_hii, s_vt, (o + 1.0 + uv * f32(n0 >> l)) / vec2f(textureDimensions(t_hii)), 2, 0.0);
}
fn crf_knot(row: u32, p: vec3f, px: f32) -> CrfKnot {
  let r = max(length(p), 1e-6);
  let cell = vt_tables[row + HII_MAP];
  let uv = hii_oct(p / r);
  let lod = clamp(log2(max(px / r * cell.z / 3.5449077, 1e-6)), 0.0, log2(cell.z / 8.0));
  let l = u32(lod);
  var m = crf_level(cell, uv, l);
  if (lod - f32(l) > 0.01) { m = mix(m, crf_level(cell, uv, l + 1u), lod - f32(l)); }
  if (m.w < 1e-3) { return CrfKnot(0.0, 0.0, 0.0, 0.0, r); }
  let q = vt_tables[row].x * exp(m.xyz / m.w);
  return CrfKnot(q.x, q.y, q.z, min(m.w, 1.0), r);
}

fn crf_softplus(x: f32) -> f32 { return select(log(1.0 + exp(clamp(x, -30.0, 30.0))), x, x > 30.0); }
// Mean over a step of a softened 0..1 rise at 0, x running from x0 to x1.
fn crf_past(x0: f32, x1: f32, s: f32) -> f32 {
  if (abs(x1 - x0) < 0.05 * s) { return 1.0 / (1.0 + exp(-clamp(0.5 * (x0 + x1) / s, -40.0, 40.0))); }
  return clamp(s * (crf_softplus(x1 / s) - crf_softplus(x0 / s)) / (x1 - x0), 0.0, 1.0);
}
fn crf_refill(a: f32, b: f32, rho: f32, R: f32) -> f32 {
  let gap = R - b;
  if (gap <= 0.0) { return 0.0; }
  let x = max(gap * max(CRF_SOURCE_PC - rho, 0.02) / max(rho * a, 1e-6), 1e-4);
  return CRF_SCATTERED + (1.0 - CRF_SCATTERED) * (1.0 - (1.0 - exp(-x)) / x);
}

// What the crafted gas does to one step of a region.
struct CrfStep {
  glow: f32,    // the cavity's glow is multiplied by this
  skin: f32,    // light of the skins, 1e49/s per pc^3
  left: f32,    // share of the photons left in them (which lines shine)
  shade: f32,   // share of the step in shadow
  star: f32,    // starlight is multiplied by this
  gas: f32,     // crafted gas here, H per cm^3
  over: f32,    // ... and between it and the light
}
// [hook] hii_step: p0, p1 the step's ends, pm a point in it (pc from the star). R, K, w, V: the direction's cavity profile;
// used: share of its light that profile uses; q: the region's ionising light.
fn crf_step(slot: u32, row: u32, p0: vec3f, p1: vec3f, pm: vec3f, px: f32, R: f32, K: f32, w: f32, V: f32, used: f32, q: f32) -> CrfStep {
  var o = CrfStep(1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0);
  let c = &crf_at[slot];
  if ((*c).at == 0u) { return o; }
  if (!(*c).held) { (*c).knot = crf_knot(row, p0, px); }
  let A = (*c).knot;
  let B = crf_knot(row, p1, px);
  (*c).knot = B;
  (*c).held = true;
  if ((*c).ids != 0u) { o.gas = crf_density((*c).at, (*c).ids, pm, px).n * clamp(vt_phi / max(vt_phi_wide, 1e-4), 0.2, 4.0); }
  if (A.c <= 0.0 && B.c <= 0.0) { return o; }
  // Where only one end is covered the other borrows its distances.
  var P = A;
  var Q = B;
  if (A.c <= 0.0) { P = B; }
  if (B.c <= 0.0) { Q = A; }
  let cover = 0.5 * (A.c + B.c);
  let rho = 0.5 * (P.rho + Q.rho);
  let am = 0.5 * (P.a + Q.a);
  let bm = 0.5 * (P.b + Q.b);
  let deep = max(CRF_SKIN * rho, 0.5 * px);
  let soft = max(0.35 * px, 0.25 * deep);
  let back = crf_refill(am, bm, rho, R);
  let e0 = P.a - A.r;
  let e1 = Q.a - B.r;
  let shade = crf_past(-e0, -e1, soft);
  let behind = crf_past(A.r - P.b, B.r - Q.b, max(0.5 * rho, soft));
  if (am < R) {
    let share = 1.0 - used * (1.0 - hii_left(K, w, am / R, V));
    let S = am / deep;
    let J = share * q / (12.566371 * (am * am * am * hii_volume(S, 0.0) + 2.0 * soft * soft * am * hii_depth(S, 0.0)));
    o.skin = cover * J * max(hii_edge_mean(e0, e1, 1.0 / deep, soft), 0.0);
    o.left = share * (1.0 - exp(-max(0.5 * (e0 + e1), 0.0) / deep));
  }
  o.glow = max(1.0 - cover * (shade - behind * back), 0.0);
  o.shade = cover * shade;
  o.star = 1.0 - cover * behind * (1.0 - back);
  o.over = cover * shade * o.gas * max(-0.5 * (e0 + e1), 0.0);
  return o;
}
// [hook] hii_step: small bodies between ray depths ta and tb (pc along the ray): hydrogen, low ions, dust.
fn crf_bodies(slot: u32, tb: f32) -> vec3f {
  var o = vec3f(0.0);
  let c = &crf_at[slot];
  while ((*c).next < (*c).glows) {
    let b = crf_body[slot * CRF_HELD + (*c).next];
    if (b.t >= tb) { break; }
    o += vec3f(b.h, b.l, b.dust);
    (*c).next += 1u;
  }
  return o;
}
