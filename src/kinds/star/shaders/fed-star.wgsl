// A neutron star that is fed: columns on its poles, curtains of falling gas, a burning ocean, an atmosphere lifted by its own light. Line by line from cloud/compact-look-4 (compact-look/star2.cpp, `feed_star`) and cloud/compact-look-3
// (ns.py, `flame`, `media`). Lengths in radii of the star; it turns about z, and the axis of its field leans in the x-z plane of the axes that turn with it. Part of feeding.wgsl, whose rows 505 to 511 hold its numbers.
struct FedStar {
  radius: f32, tilt: f32, high: f32, wall: f32,                             // over the pair's distance; lean of the field; height of a column and its heat
  thick: f32, bubble: f32, rin: f32, fall: f32,                             // opacity of the wall; contrast of its bubbles; where the field takes the gas; opacity of the curtains
  fall_w: f32, fall_t: f32, arc: f32, back: f32,                            // width of a curtain, its heat; how far round it goes; light of the columns on the crust
  m: f32, turn: f32, t: f32, wide: f32,                                     // GM/c^2; its place in its turn; time of the patterns; width of a wall
  pole4: f32, belt4: f32, swell: f32, swell_t: f32,                         // heat of the crust; radius of a lifted atmosphere, 0: none, and its heat
  burnt: f32, burn_t: f32, cool: f32, spare: f32, spot: vec3f,              // how far a front has come from where it began, below -1: no burst; its heat; how fast its ash cools
}
fn fs_load() {
  let a = fd_row(505u); fs.radius = a.x; fs.tilt = a.y; fs.high = a.z; fs.wall = a.w; let b = fd_row(506u); fs.thick = b.x; fs.bubble = b.y; fs.rin = b.z; fs.fall = b.w; let c = fd_row(507u); fs.fall_w = c.x; fs.fall_t = c.y; fs.arc = c.z; fs.back = c.w;
  let d = fd_row(508u); fs.m = d.x; fs.turn = d.y; fs.t = d.z; fs.wide = d.w; let e = fd_row(509u); fs.pole4 = e.x; fs.belt4 = e.y; fs.swell = e.z; fs.swell_t = e.w; let f = fd_row(510u); fs.burnt = f.x; fs.burn_t = f.y; fs.cool = f.z; fs.spot = fd_row(511u).xyz;
}
fn fs_turned(p: vec3f, a: f32) -> vec3f { let c = cos(a); let s = sin(a); return vec3f(c * p.x - s * p.y, s * p.x + c * p.y, p.z); }
fn fs_dim(r: f32) -> f32 { return sqrt(max(1.0 - 2.0 * fs.m / r, 0.1)); }
fn fs_shift(r: f32, k: vec3f, v: vec3f) -> f32 { return sqrt(max(1.0 - 2.0 * fs.m / r, 0.01)) * sqrt(1.0 - min(dot(v, v), 0.97)) / (1.0 - dot(v, k)); }
fn fs_columns(p: vec3f, r: f32, k: vec3f) -> FdGas {
  var g = FdGas(0.0, vec3f(0.0), vec3f(0.0)); let st = sin(fs.tilt); let ct = cos(fs.tilt); let mz = st * p.x + ct * p.z; let mx = ct * p.x - st * p.z; let mu = mz / r; let s2 = max(1.0 - mu * mu, 1e-6); let side = select(-1.0, 1.0, mu > 0.0); let l = r / s2 / fs.rin;
  if (l < 0.55 || l > 1.8 || r > fs.rin * 1.05) { return g; }
  let ph = atan2(p.y, mx * side); let id = select(53.0, 0.0, side > 0.0); let c = cos(ph); let sn = sin(ph); let t = fs.t;      // ph = 0: the side that leans to the disc
  let d = (l - 1.0 - 0.05 * sn_noise(vec3f(c * 1.5, sn * 1.5, id), 601u) - 0.02 * sn_noise(vec3f(c * 6.0, sn * 6.0, id), 602u)) / fs.fall_w; if (abs(d) > 3.2) { return g; }
  var span = sn_smooth(-fs.arc, fs.arc * 0.9 + 0.1, c - 0.1 * sn_noise(vec3f(c * 3.0, sn * 3.0, id + 9.0), 603u) - (0.75 - fs.arc)); span *= span * (0.55 + 0.45 * sn_smooth(-0.6, 1.0, c)); if (span <= 0.0) { return g; }
  // Gas is loaded unevenly along the arc; more gas stands higher. Light holds the gas up over a depth, so the wall ends in a slow fade, and the curtain just above it is lit from below.
  let h = r - 1.0; let load = span * exp(0.55 * sn_noise(vec3f(c * 5.0, sn * 5.0, id + 31.0), 631u) + 0.30 * sn_noise(vec3f(c * 13.0, sn * 13.0, id + 32.0), 632u)); let Hs = fs.high * pow(load, 0.55) * (1.0 + 0.05 * sn_noise(vec3f(c * 6.0, sn * 6.0, t * 6.0 + id), 604u)); let y = h / max(Hs, 1e-4); let wall = exp(-d * d);
  let fold = sn_fbm(vec3f(c * 10.0, sn * 10.0, d * 0.8 + id), 633u, 4u, 0.6); let v = min(sqrt(2.0 * fs.m * max(1.0 / r - 1.0 / fs.rin, 0.003)), 0.75);
  if (y < 2.6) {
    // Bubbles of light rise through it: rounded cells, taller than wide.
    let q = vec3f(ph * 34.0, d * 1.1 + id, h / fs.high * 7.0 - t * 5.0); let w = sn_noise3(q * 0.45, 611u) * 0.8; let cell = sn_ridge(vec3f(q.x * 0.55, q.y, q.z * 0.32) + w, 612u, 4u, 0.55, 0.9); let fine = sn_fbm(vec3f(q.x * 1.5, q.y * 2.0, q.z * 0.8) + w, 613u, 4u, 0.6);
    let al = fs.thick * wall / (1.0 + exp((y - 1.0) / 0.20)) * exp(0.40 * fine) * (1.0 + 0.5 * exp(-y * 3.0));
    if (al > 1e-3) { let T = fs.wall * pow(1.10 - 0.74 * sn_smooth(0.0, 1.35, y), 0.25) * (1.0 + fs.bubble * (2.2 * (cell - 0.28) + 0.5 * fine)) * (0.80 + 0.20 * exp(-2.5 * d * d)) * mix(1.0, 0.80, sn_smooth(0.8, 1.5, y)); g.a += al; g.s += fd_glow(T * fs_dim(r)) * al; }
  }
  // Free fall: the disc's edge lets go in tongues, so the curtain is a sheet of folds, each a bundle of thinner ones, drawn out along the field as the gas speeds up.
  let lr = log(r); let tongue = sn_fbm(vec3f(c * 5.0, sn * 5.0, id + 0.15 * lr), 621u, 3u, 0.6); let str = sn_fbm(vec3f(c * 24.0, sn * 24.0, d * 0.7 + id + 0.3 * lr), 623u, 4u, 0.62); let knot = sn_fbm(vec3f(c * 11.0, sn * 11.0, lr * 4.0 + t * 2.4 / max(sqrt(r), 1.0) + id), 622u, 4u, 0.6);
  // Light brakes the gas above the shock and evens it out.
  let al = fs.fall * pow(r, -2.5) / (v / 0.5 + 0.05) * exp(-sn_sq(d - 0.7 * fold)) * load * exp(tongue + (0.65 * str + 0.45 * knot) * sn_smooth(0.9, 3.2, y) - 0.75) * (1.0 - 1.0 / (1.0 + exp(min((y - 1.05) / 0.22, 80.0)))) * sn_smooth(1.0, 0.62, r / fs.rin);
  let cb = sqrt(1.0 + 3.0 * mu * mu); let er = p / r; let mv = vec3f(st, 0.0, ct); let et = normalize(er * mu - mv); let D = fs_shift(r, k, (er * (-2.0 * abs(mu) / cb) + et * (-side * sqrt(s2) / cb)) * v);
  let base = mv * side + normalize(vec3f(ct, 0.0, -st) * side * c + vec3f(0.0, sn, 0.0)) / sqrt(fs.rin); let dv = p - normalize(base) * (1.0 + 0.5 * Hs); let e2 = dot(dv, dv); let gleam = fs.high * fs.arc * 0.55 / (e2 + sn_sq(fs.high) * 0.5); let cl = dot(k, dv) / sqrt(e2 + 1e-6);
  g.a += al; g.j += fd_glow(fs.wall * 0.90 * D) * (al * gleam * 0.080 * (1.0 + cl * cl) * 0.75); g.s += fd_glow(fs.fall_t * D * pow(r, -0.25)) * (al * 0.25); return g;
}
fn fs_gas(q: vec3f, r: f32, k: vec3f) -> FdGas {
  var g = FdGas(0.0, vec3f(0.0), vec3f(0.0)); let p = fs_turned(q, -fs.turn);
  if (fs.high > 0.0) { g = fs_columns(p, r, fs_turned(k, -fs.turn)); }
  if (fs.swell > 0.0) {
    // The atmosphere that light has lifted: density as r^-4, in streamers.
    let t = fs.t; let e = p / r; let lr = log(r); let n = sn_fbm(e * 2.4 + vec3f(0.0, 0.0, 1.6 * lr - 3.0 * t), 81u, 6u, 0.6); let n2 = sn_ridge(e * 3.4 + vec3f(0.0, 0.0, 1.1 * lr - 2.0 * t), 87u, 5u, 0.6, 0.9); let x = r / fs.swell;
    let al = 2.2 / fs.swell * min(pow(x, select(-4.0, -6.0, x < 1.0)) * exp(0.75 * n + 1.2 * (n2 - 0.35)), 300.0); g.a += al; g.s += fd_glow(fs_shift(r, k, q / r * (0.04 * min(x, 2.0))) * fs.swell_t * pow(x, -0.62) * (1.0 + 0.05 * n)) * al;
  }
  return g;
}
fn fs_stride(q: vec3f) -> f32 {
  let r = max(length(q), 1.0); var h = select(0.06 + 0.10 * (r - 1.0), 0.12 * r, r > 1.6); if (fs.swell > 0.0) { h = min(h, 0.055 * r); }
  if (fs.high > 0.0 && r < fs.rin * 1.02) {
    let p = fs_turned(q, -fs.turn); let mu = (sin(fs.tilt) * p.x + cos(fs.tilt) * p.z) / r; let L = r / max(1.0 - mu * mu, 1e-6) / fs.rin; let de = max(0.5 * r * sqrt(r / fs.rin), 0.02); let near = (abs(L - 1.0) - 3.2 * fs.fall_w) * de;
    h = min(h, select(max(0.45 * fs.fall_w * de, 0.0012), max(0.7 * near, 0.35 * fs.fall_w * de), near > 0.0));
  }
  return h;
}
// The crust, K: heat along the field, light of the columns on it, and a burst's front spreading over a turning ocean of fuel, one Rossby radius wide, its ash cooling and combed into bands.
fn fs_flame(n: vec3f, t0: f32) -> f32 {
  let d = acos(clamp(dot(n, fs.spot), -1.0, 1.0)); let cor = 0.25 + 0.75 * abs(n.z); let u = n * 3.4 + vec3f(0.0, 0.0, 0.1 * fs.t); var q = n + vec3f(sn_noise(u, 41u) * 0.07 * cor, sn_noise(u + vec3f(7.0, 0.0, 0.0), 42u) * 0.07 * cor, sn_noise(n * 3.4 + vec3f(0.0, 7.0, 0.0), 43u) * 0.04);
  q.x += 0.010 * sn_noise(q * 14.0, 44u); q.y += 0.010 * sn_noise(q * 14.0 + vec3f(5.0, 0.0, 0.0), 45u); q.z += 0.008 * sn_noise(q * 14.0 + vec3f(0.0, 5.0, 0.0), 46u);
  let s = fs.burnt - d + 0.11 * sn_fbm(q * 3.2, 47u, 5u, 0.6) + 0.05 * sn_fbm(q * 13.0, 48u, 4u, 0.6); if (s < -0.25) { return t0; }
  let tex = 0.8 * sn_fbm(q * vec3f(6.0, 6.0, 12.0), 49u, 7u, 0.68) + 0.5 * sn_fbm(q * vec3f(2.0, 2.0, 9.0), 52u, 3u, 0.5); let head = exp(-max(s, 0.0) / 0.10) * (0.75 + 0.9 * sn_ridge(q * vec3f(6.0, 6.0, 8.0), 50u, 4u, 0.6, 0.9)); let cool = pow(1.0 + max(s, 0.0) * fs.cool, -0.32);
  let t = fs.burn_t * (cool * (1.0 + 0.11 * tex) + 0.22 * head); let w = sn_smooth(-0.035, 0.02, s + 0.03 * tex); return pow(sn_sq(sn_sq(t0)) * (1.0 - w) + sn_sq(sn_sq(t * (w + exp(min(s, 0.0) / 0.05) * 0.25 * (1.0 - w)))), 0.25);
}
fn fs_skin(q: vec3f, v: vec3f) -> vec3f {
  let n = normalize(q); let ca = clamp(-dot(n, normalize(v)), 0.0, 1.0); let p = fs_turned(n, -fs.turn); let axis = vec3f(sin(fs.tilt), 0.0, cos(fs.tilt)); let mu = dot(p, axis); let c2 = 4.0 * mu * mu / (1.0 + 3.0 * mu * mu); var t4 = fs.pole4 * c2 + fs.belt4 * (1.0 - c2);
  if (fs.high > 0.0 && fs.back > 0.0) {
    let co = asin(min(sqrt(1.0 / fs.rin), 1.0));
    for (var sd = -1.0; sd < 2.0; sd += 2.0) { for (var i = -2.0; i < 3.0; i += 1.0) {
      let a = i * 0.88 * fs.arc; let from_ = (axis * sd * cos(co) + (vec3f(cos(fs.tilt), 0.0, -sin(fs.tilt)) * (sd * cos(a)) + vec3f(0.0, sin(a), 0.0)) * sin(co)) * (1.0 + 0.4 * fs.high); let e = from_ - p; let e2 = dot(e, e) + sn_sq(fs.wide);
      t4 += sn_sq(sn_sq(fs.wall)) * fs.back * max(dot(e, p) / sqrt(e2) + 0.10, 0.0) * sn_sq(fs.wide) / e2 * 0.2;
    } }
  }
  var T = pow(t4, 0.25); if (fs.burnt > -1.0) { T = fs_flame(p, T); }
  return fd_glow(T * sqrt(1.0 - 2.0 * fs.m)) * (0.42822 + 0.92236 * ca - 0.085751 * ca * ca);
}
