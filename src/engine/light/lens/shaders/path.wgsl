// The one bent path of any number of holes, and what solid balls stand on it: the twin of src/engine/light/lens/path/index.ts, ported from the lensing study (its rules are told there).
// Lengths in one unit, that of `m`. The caller declares  var<storage, read> path_mass: array<PathMass>  and  path_ball: array<PathBall>, with their numbers in path_count: vec2u.
// #import ../path/kerr.wgsl
struct PathMass { at: vec3f, m: f32, spin: vec3f, sphere: f32, centre: vec3f, radius: f32, near: f32, group: f32, all: f32, pad: f32 }   // radius 0: a hole alone; all: GM/c^2 of its whole group
struct PathBall { at: vec3f, radius: f32, glow: vec3f, limb: f32 }
struct PathEnd { x: vec3f, d: vec3f, state: u32, ball: u32, hit: vec3f }   // state: PATH_SKY, PATH_DARK or PATH_BALL
const PATH_SKY = 1u; const PATH_DARK = 0u; const PATH_BALL = 2u; const PATH_MOST = 8u; const PATH_FAR = 1e12;
const KERR_N = 20.0; const MEDIUM_ETA = 0.08;
var<private> path_hit: PathEnd;
// The nearest ball on the straight piece from x, `l` long. True: the ray ends on it.
fn path_meets(x: vec3f, d: vec3f, l: f32) -> bool {
  var best = l; var which = -1;
  for (var i = 0u; i < path_count.y; i++) {
    let b = path_ball[i]; let o = b.at - x; let S = dot(o, d); let p = o - S * d; let h2 = b.radius * b.radius - dot(p, p);
    if (h2 <= 0.0) { continue; }
    let t = S - sqrt(h2); if (t >= 0.0 && t < best) { best = t; which = i32(i); }
  }
  if (which < 0) { return false; }
  path_hit = PathEnd(x, d, PATH_BALL, u32(which), x + best * d); return true;
}
struct PathRay { x: vec3f, d: vec3f }
struct PathBend { k: vec3f, ahead: f32 }
fn bend_rule(l: PathMass, m: f32, c: vec3f, x: vec3f, d: vec3f) -> PathBend {
  let r = c - x; let S = dot(r, d); let p = r - S * d; let b2 = max(dot(p, p), 1e-20); let b = sqrt(b2); let r0 = sqrt(b2 + S * S); let f = select(b2 / (r0 * (r0 - S)), 1.0 + S / r0, S > 0.0);
  let mb = m / b; let al = 2.0 * mb * f + 0.5 * f * (3.75 * 3.14159265) * mb * mb; var k = p * (al / b);
  if (l.group == 0.0 && any(l.spin != vec3f(0.0))) { let w = cross(l.spin, d); k -= 2.0 * f * mb * mb * (w - 2.0 * dot(w, p) / b2 * p); }
  return PathBend(k, r0);
}
fn curve_to(m: f32, c: vec3f, x: vec3f, d: vec3f, s1: f32) -> PathRay {
  let r = c - x; let S = dot(r, d); let p = r - S * d; let b2 = dot(p, p); let r0 = sqrt(b2 + S * S); let t = s1 - S; let r1 = sqrt(b2 + t * t); var sl = 2.0 * m * (t / r1 + S / r0) / max(b2, 1e-20); var y = 2.0 * m / max(b2, 1e-20) * (r1 - r0 + s1 * S / r0);
  if (t < 0.0 && S > 0.0) { sl = 2.0 * m * ((S - t) / r0) * ((S + t) / r1) / (S * r1 - t * r0); y = 2.0 * m * (s1 / r0) * (s1 / r0) / (r1 + (r0 - s1 * S / r0)); }
  return PathRay(x + d * s1 + p * y, normalize(d + p * sl));
}
fn spin_axes(s: vec3f) -> mat3x3f {   // as columns: right, forward, along the spin
  let a = length(s); if (a < 1e-9) { return mat3x3f(1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0); }
  let z = s / a; let x = normalize(cross(select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(z.x) < 0.9), z)); return mat3x3f(x, cross(z, x), z);
}
// Through the sphere of one hole. False: it ended there, in the hole or on a ball (path_hit).
fn kerr_through(l: PathMass, ray: ptr<function, PathRay>) -> bool {
  let M = spin_axes(l.spin); let a = -length(l.spin); let X = ((*ray).x - l.at) * M / l.m; let rho = length(X); var p = kerr_start(X * (bl_from_iso(rho, a) / rho), (*ray).d * M, a); let uo = 1.0 / bl_from_iso(l.sphere / l.m, a); let uh = 1.0 / (1.0 + sqrt(1.0 - a * a)); var was = (*ray).x;
  for (var i = 0; i < 600; i++) {
    var h = kerr_h(p, a, KERR_N); var o = kerr_step(p, a, h);
    if (o.u >= uh * 0.985) { break; }
    let leaves = o.u <= uo && o.v < 0.0;
    if (leaves) { h *= min(1.0, (p.u - uo) / max(p.u - o.u, 1e-20)); for (var j = 0; j < 3; j++) { o = kerr_step(p, a, h); h -= (o.u - uo) / o.v; } o = kerr_step(p, a, h); }
    p = o;
    if (path_count.y > 0u || leaves) {
      let e = kerr_place(p, a, uo * 0.5); let r = 1.0 / p.u; let now = l.at + M * (e.x * (iso_from_bl(r, a) / r * l.m)); let c = now - was; let long = length(c);
      if (long > 0.0 && path_meets(was, c / long, long)) { return false; }
      was = now; if (leaves) { *ray = PathRay(now, normalize(M * e.d)); return true; }
    }
  }
  path_hit = PathEnd((*ray).x, (*ray).d, PATH_DARK, 0u, vec3f(0.0)); return false;
}
struct Medium4 { n: f32, g: vec3f }
fn medium_n2(x: vec3f, group: f32) -> Medium4 {
  var S = 0.0; var g = vec3f(0.0);
  for (var i = 0u; i < path_count.x; i++) { let l = path_mass[i]; if (l.group != group) { continue; } let a = x - l.at; let r = length(a); let m = 0.5 * l.m; S += m / r; g -= a * (m / r / r / r); }
  let s1 = max(1.0 - S, 1e-6); let n = (1.0 + S) * (1.0 + S) * (1.0 + S) / s1; return Medium4(n, n * n * (3.0 / (1.0 + S) + 1.0 / s1) * g);
}
fn medium_through(l: PathMass, ray: ptr<function, PathRay>) -> bool {
  var x = (*ray).x; var p = medium_n2(x, l.group).n * (*ray).d;
  for (var k = 0; k < 3000; k++) {
    let c = x - l.centre; let u = normalize(p); let pr = dot(c, u); let left = -pr + sqrt(max(pr * pr + l.radius * l.radius - dot(c, c), 0.0)); var h = 1e20;
    for (var i = 0u; i < path_count.x; i++) { let o = path_mass[i]; if (o.group == l.group) { h = min(h, MEDIUM_ETA * length(x - o.at)); } }
    let last = h >= left; if (last) { h = left; }
    let a = medium_n2(x, l.group); let s = h / a.n; let b = medium_n2(x + 0.5 * s * (p + 0.25 * s * a.g), l.group).g; let e = medium_n2(x + s * (p + 0.5 * s * b), l.group).g;
    let to = x + s * (p + s / 6.0 * (a.g + 2.0 * b)); p += s / 6.0 * (a.g + 4.0 * b + e); let q = to - x; let long = length(q); let hit = path_count.y > 0u && long > 0.0 && path_meets(x, q / long, long); x = to; if (hit) { return false; }
    for (var i = 0u; i < path_count.x; i++) {
      let o = path_mass[i]; if (o.group != l.group) { continue; } let v = x - o.at; let r2 = dot(v, v);
      if (r2 < 0.2704 * o.m * o.m || (r2 < o.m * o.m && dot(v, p) < 0.0)) { path_hit = PathEnd(x, u, PATH_DARK, 0u, vec3f(0.0)); return false; }
    }
    if (last) { *ray = PathRay(x, normalize(p)); return true; }
  }
  path_hit = PathEnd(x, p, PATH_DARK, 0u, vec3f(0.0)); return false;
}
fn path_end(eye: vec3f, way: vec3f) -> PathEnd {
  var x = eye; var d = way; var done = array<u32, 8>(); let n = min(path_count.x, PATH_MOST);
  for (var guard = 0u; guard < 4u * n + 4u; guard++) {
    var best = 1e30; var bi = -1; var typ = 0;
    for (var i = 0u; i < n; i++) {
      if (done[i] == 1u) { continue; }
      let l = path_mass[i]; let one = l.group != 0.0; let fresh = done[i] == 0u; let R = select(l.sphere, l.radius, one); let r = select(l.at, l.centre, one) - x; let S = dot(r, d); let across = r - S * d; let b2 = dot(across, across); let r2 = dot(r, r);
      if (fresh && r2 <= R * R * 1.00001) { if (best > 0.0 || typ == 0) { best = 0.0; bi = i32(i); typ = 2; } continue; }
      let bs = select(min(l.near, R), R, one);
      if (fresh && S > 0.0 && b2 < bs * bs) { let s = S - sqrt(R * R - b2); if (s < best) { best = s; bi = i32(i); typ = 2; } continue; }
      let s = bend_rule(l, l.m, l.at, x, d).ahead; if (s < best) { best = s; bi = i32(i); typ = 1; }
    }
    if (bi < 0) { break; }
    let l = path_mass[bi]; var ex = vec3f(0.0); var ed = vec3f(0.0); var any_ = false;
    // Holes still to come pull on this leg already.
    for (var i = 0u; i < n; i++) { let o = path_mass[i]; if (done[i] == 1u || i32(i) == bi || (o.group != 0.0 && o.group == l.group)) { continue; } let c = curve_to(o.m, o.at, x, d, best); ex += c.x - x - d * best; ed += c.d / dot(c.d, d) - d; any_ = true; }
    if (any_) { x += ex - ed * best; d = normalize(d + ed); }
    if (typ == 1) { let k = bend_rule(l, l.m, l.at, x, d); if (path_meets(x, d, k.ahead)) { return path_hit; } x += d * k.ahead; d = normalize(d + k.k); done[bi] = 1u; continue; }
    if (best > 0.0) { if (path_meets(x, d, best)) { return path_hit; } let c = curve_to(select(l.m, l.all, l.group != 0.0), select(l.at, l.centre, l.group != 0.0), x, d, best); x = c.x; d = c.d; }
    var ray = PathRay(x, d);
    if (l.group == 0.0) { if (!kerr_through(l, &ray)) { return path_hit; } x = ray.x; d = ray.d; done[bi] = 2u; continue; }
    if (!medium_through(l, &ray)) { return path_hit; }
    x = ray.x; d = ray.d; for (var i = 0u; i < n; i++) { if (path_mass[i].group == l.group) { done[i] = 1u; } }
    let k = bend_rule(l, l.all, l.centre, x, d); if (path_meets(x, d, k.ahead)) { return path_hit; } x += d * k.ahead; d = normalize(d + k.k);
  }
  if (path_meets(x, d, PATH_FAR)) { return path_hit; }
  return PathEnd(x, d, PATH_SKY, 0u, vec3f(0.0));
}
