// #import ../noise.wgsl
// #import ../layer.wgsl
// Discs boiled away by a hot star near by, and the glowing wall of their cloud behind them: photoreal/tools/objects/planet-discs-3/proplyd.py (front, march, nebula), line by line.
// The wall there was painted on the picture; here it hangs in the directions that picture saw it in, so a turning eye sees it stand still.
struct Boiled { at: vec4f, sun: vec4f, pole: vec4f, more: vec4f }   // place, radius of the front; way to the hot star, length of the tail; pole of its disc, disc radius; rim's light, own star's light, dust depth, key
struct Boil {
  near: vec4f, right: vec4f, up: vec4f, fwd: vec4f,   // as in march.wgsl
  wall_right: vec4f, wall_up: vec4f, wall_fwd: vec4f, // axes of the picture the wall was made for; and: its cells across, seed, its light
  hot: vec4f, unit: vec4f, turn: vec4u,               // place of the hot star on the wall; light of 1; passes done, first row, how many
  all: array<Boiled, 12>,
}
@group(0) @binding(0) var<uniform> m: Boil;
const CH = vec3f(1.0, .045, .20); const CO = vec3f(.10, .95, .62); const CN = vec3f(1.0, .11, .02); const KE = vec3f(.80, 1.0, 1.28);
// Signed measure to the front: under 0 inside. ax: along the way to the hot star; rc: distance from that axis.
fn front(ax: f32, rc: f32, a: f32, L: f32) -> f32 {
  if (ax > 0.0) { return sqrt(ax * ax + rc * rc) / a - 1.0; }
  let s = -ax / L;
  if (s >= 1.0) { return 1.0 + s; }
  let w = a * pow(1.0 - pow(max(s, 0.0), 1.7), 1.25) * (1.0 + 0.30 * s * (1.0 - s)); return rc / max(w, 0.02 * a) - 1.0;
}
fn wall(d: vec3f) -> vec3f {
  let z = dot(d, m.wall_fwd.xyz); if (z < 0.05) { return vec3f(0.0); }
  // In widths of that picture from its middle, down positive.
  let a = dot(d, m.wall_right.xyz) / z * m.wall_right.w; let b = -dot(d, m.wall_up.xyz) / z * m.wall_right.w; let sd = i32(m.wall_up.w);
  let q = fbm(vec3f(a * .6, b * .6, 1.7), 5, sd + 3); let q2 = fbm(vec3f(a * .6 + 9.0, b * .6, 4.7), 5, sd + 4); let n = fbm(vec3f(a * .9 + .7 * q, b * .9 + .7 * q2, .3), 10, sd); let n2 = fbm(vec3f(a * .9 + .9 * q2 + .15 * n, b * .9 - .9 * q, 3.3), 4, sd + 7);
  let fil = pow(max(1.0 - 6.0 * abs(n2), 0.0), 2.0); let near = 1.0 / (1.0 + ((a - m.hot.x) * (a - m.hot.x) + (b - m.hot.y) * (b - m.hot.y)) / 3.0); let k = fbm(vec3f(a * .55 - .5 * q2, b * .55 + .5 * q, 8.1), 10, sd + 11); let lane = exp(-3.2 * max(k - .05, 0.0) * 2.0);
  let H = (.55 + .35 * exp(1.5 * n) + .35 * fil) * (.45 + .9 * near); let O = (.8 + .7 * q + .35 * n) * (1.5 * near); let N = (.30 + .8 * fil) * exp(.9 * n) * .5;
  return max((H * CH + O * CO * .85 + N * CN * .45 + .10 * vec3f(.9, .95, 1.0)) * pow(vec3f(lane), vec3f(.8, 1.0, 1.28)), vec3f(0.0));
}
@compute @workgroup_size(8, 4)
fn boiled(@builtin(global_invocation_id) id: vec3u) {
  let texel = vec2u(id.x, id.y + m.turn.y);
  if (f32(texel.x) >= m.up.w || f32(texel.y) >= m.fwd.w) { return; }
  cast_dice(texel, m.turn.x);
  let u = (f32(texel.x) + chance() - 0.5 * m.up.w) * m.right.w; let v = -(f32(texel.y) + chance() - 0.5 * m.fwd.w) * m.right.w; let to = m.fwd.xyz + u * m.right.xyz + v * m.up.xyz; let len = length(to); let d = to / len;
  let base = m.near.xyz + m.near.w * (u * m.right.xyz + v * m.up.xyz); let from_eye = m.near.w * len;
  var T = vec3f(1.0); var c = vec3f(0.0); var dist = 0.0;
  for (var k = 0u; k < m.turn.z; k++) {                                                              // from near to far
    let o = m.all[k]; let a = o.at.w; let L = o.sun.w; let rd = o.pole.w; let sun = o.sun.xyz; let pole = o.pole.xyz; let rim = o.more.x; let key = i32(o.more.w);
    let mid = o.at.xyz - 0.42 * L * sun - base; let R = 0.62 * L + 1.7 * a; let b = dot(mid, d); let q = b * b - (dot(mid, mid) - R * R);
    if (q <= 0.0 || b + from_eye < 0.0) { continue; }
    var s = b - sqrt(q); let end = b + sqrt(q); s += chance() * 0.05 * a;
    for (var ns = 0; ns < 9000 && s < end; ns++) {
      let p = base + s * d - o.at.xyz; let r = length(p) + 1e-6; let al = dot(p, sun); let rc = sqrt(max(r * r - al * al, 0.0));
      let n1 = fbm(p / a * 1.1, 4, key); let f = front(al, rc, a * (1.0 + (0.09 + 0.16 * clamp(-al / L, 0.0, 1.0)) * n1), L);
      let zd = dot(p, pole); let Rd = sqrt(max(r * r - zd * zd, 0.0)); let H = 0.06 * rd * pow(Rd / rd, 1.25) + 0.004 * rd;
      var ds = min(max(0.22 * abs(f) * a, 0.014 * a), 0.12 * a);
      if (Rd < 1.5 * rd) { ds = min(ds, max(0.35 * abs(abs(zd) - 2.5 * H), 0.25 * H)); }
      ds *= 0.6 + 0.8 * chance(); var e = 0.0; var eo = 0.0; var en = 0.0; var kap = 0.0; let tail = exp(2.2 * min(al, 0.0) / L);
      if (f > 0.0 && f < 2.2) {                                                                      // ionized flow: falls away fast outside the front
        let mu = clamp((al / r + 0.30) / 1.30, 0.0, 1.0); let day = pow(mu, 1.6) + 0.055 * tail;       // behind, only light the nebula sends round
        let st = exp(0.8 * fbm(vec3f(al / a * 0.7, rc / a * 3.0 + n1, atan2(p.y, p.z) * 1.3), 4, key + 9)); let g = day * rim / a * st;
        e = g * 7.0 * exp(-f * 7.0); eo = g * 6.5 * (1.0 - exp(-f * 30.0)) * exp(-f * 5.2); en = g * 14.0 * exp(-f * 38.0);
      } else if (f <= 0.0) {                                                                         // neutral flow with its dust; it glows red just inside the front
        kap = o.more.z / a * pow(min(rd / r, 1.0), 1.2) * exp(1.3 * n1); en = 0.05 * rim / a * exp(f * 14.0) * (0.25 + 0.75 * tail);
      }
      var sh = 1.0;
      if (Rd < 1.7 * rd && abs(zd) < 6.0 * H) {
        let w = 1.0 + 0.5 * fbm(p / rd * 5.0, 3, key + 30); let zh = exp(-0.5 * (zd / H) * (zd / H)); let x = Rd / rd + 0.05;
        kap += 26.0 / rd / x / (0.09 * pow(x, 0.25)) * exp(-pow(Rd / rd, 5.0)) * zh * w;
        if (zd * dot(sun, pole) > 0.0 && Rd < rd) { let y = (abs(zd) / H - 3.2) / 0.5; en += 0.35 * rim / rd * exp(-0.5 * y * y) * 0.4; }   // [O I] skin on the lit face
        sh = exp(-min(26.0 * 0.8 * zh * log(1.0 + Rd / rd / 0.05) / 0.09, 60.0));
      }
      let j = e * CH + eo * CO * 0.55 + en * CN * 0.6 + kap * KE * 0.55 * o.more.y * (sh + 0.03) / (r * r + 9.0) * vec3f(1.25, 1.0, 0.62);
      if (s + from_eye > 0.0) { let dt = kap * KE * ds; let w1 = select(dt, 1.0 - exp(-dt), dt > vec3f(1e-3)); c += T * j * select(vec3f(1.0), w1 / max(dt, vec3f(1e-30)), dt > vec3f(1e-3)) * ds; T *= 1.0 - w1; }
      s += ds;
      if (dist == 0.0 && T.y < 0.7) { dist = max(s + from_eye, 1e-6); }
      if (T.x < 2e-3) { break; }
    }
    if (T.x < 2e-3) { T = vec3f(0.0); break; }
  }
  c += T * wall(d) * m.wall_fwd.w;
  keep(texel, m.turn.x, c / m.unit.xyz, T, dist);
}
