// A star that feeds a dead one, marched as one body of gas: disc, stream, splash, wind, the curtain of a magnetic white dwarf, and the egg-shaped star the gas comes from. Line by line from cloud/compact-look-4
// (compact-look/gas.h, feed2.cpp; stars-look/donor.h); src/photometric/body/feeding.ts gives the rows. Lengths: the distance between the two. The eater at the origin, the star at (1, 0, 0), all turn anticlockwise about z; the axes turn with them.
// Exact: the star's shape, the stream's way, light's way round a mass that does not turn, Doppler shift and redshift, light through the given gas.
// Not exact: one opacity for all light, the disc's profile upward, its waves, its bulge, the splash's shape, one scattering in the wind. The disc's texture is a flow solved once (feeding-flow.ts).
// Needs star-noise.wgsl.
const FD_RINGS = 16u;                                                        // where each ring of the flow stands in its loop, and how far round
const FD_HEAT = 512u;                                                        // heat of the disc by ln r, 512 of them, four a texel
const FD_PATH = 640u;                                                        // the stream's way: x, y, u, v; then time of flight, width
const FD_MAPS = 2701u;                                                       // from here on: light (one layer), net of the nearest point of the way (3), heat on the star (4), its skin (49), the flow
const FD_NEAR = 5402u;
const FD_WARM = 13505u;
const FD_SKIN = 24309u;
const FD_FLOW = 156658u;
const FD_NETS = 160u;
const FD_LEAST_PX = 4.0;                                                     // a pair whose distance is less, pixels, stays two points
struct Feeding {
  q: f32, rd: f32, hr: f32, tau: f32, tex: f32, heat: f32, shock: f32, bulge: f32,
  phi: f32, ri: f32, spot: f32, spray: f32, warp: f32, warp_at: f32, wind: f32, line: f32,
  inner: vec3f, st_w: f32, st_tau: f32, st_t: f32, rin: f32, rwd: f32,
  twd: f32, pot0: f32, xl1: f32, lit: f32, t2: f32, m: f32, grav: f32, dtex: f32,
  levels: u32, bends: f32, gm: f32, mag: f32, mag_axis: vec3f, mag_w: f32, mag_a: f32, mag_t: f32,
  mag_s: f32, mag0: f32, mag1: f32, stride: f32, soft: f32, wave: f32, st_lit: f32, fine: f32,
  turn: f32, t: f32, t6: f32, born: f32, seed: f32, path: f32, hydrogen: vec3f,                                       // its lines in the picture's bands, over the light beside them
}
struct FdGas { a: f32, s: vec3f, j: vec3f }                                   // opacity, light given off, light scattered
struct FdShape { z0: f32, H: f32, sh: f32, d: f32 }
struct FdSeen { light: vec3f, through: f32, dist: f32 }
var<private> fd: Feeding;
var<private> fs: FedStar;
var<private> fd_drawn: bool;
fn fd_row(i: u32) -> vec4f { return table_texel((view.remnants >> 8u) & 255u, i); }
fn fd_load() {
  let a = fd_row(3u); fd.q = a.x; fd.rd = a.y; fd.hr = a.z; fd.tau = a.w; let b = fd_row(4u); fd.tex = b.x; fd.heat = b.y; fd.shock = b.z; fd.bulge = b.w;
  let c = fd_row(5u); fd.phi = c.x; fd.ri = c.y; fd.spot = c.z; fd.spray = c.w; let d = fd_row(6u); fd.warp = d.x; fd.warp_at = d.y; fd.wind = d.z; fd.line = d.w;
  let e = fd_row(7u); fd.inner = e.xyz; fd.st_w = e.w; let f = fd_row(8u); fd.st_tau = f.x; fd.st_t = f.y; fd.rin = f.z; fd.rwd = f.w;
  let g = fd_row(9u); fd.twd = g.x; fd.pot0 = g.y; fd.xl1 = g.z; fd.lit = g.w; let h = fd_row(10u); fd.t2 = h.x; fd.m = h.y; fd.grav = h.z; fd.dtex = h.w;
  let i = fd_row(11u); fd.levels = u32(i.x); fd.bends = i.y; fd.gm = i.z; fd.mag = i.w; let j = fd_row(12u); fd.mag_axis = j.xyz; fd.mag_w = j.w; let k = fd_row(13u); fd.mag_a = k.x; fd.mag_t = k.y; fd.mag_s = k.z; fd.mag0 = k.w;
  let l = fd_row(14u); fd.mag1 = l.x; fd.stride = l.y; fd.soft = l.z; fd.wave = l.w; let m = fd_row(15u); fd.st_lit = m.x; fd.fine = m.y; fd.seed = m.z; fd.path = m.w;
  fs_load();
  let n = fd_row(500u); fd.hydrogen = vec3f(fd_row(501u).w, fd_row(502u).w, fd_row(503u).w); fd.turn = n.x; fd.t = n.y; fd.t6 = n.z; fd.born = n.w;
}
fn fd_glow(kelvin: f32) -> vec3f {
  let x = clamp((log(max(kelvin, 1.0)) - 6.2146081) / 16.811243, 0.0, 1.0) * 2700.0; let i = min(u32(x), 2699u);
  return exp(mix(fd_row(FD_MAPS + i).rgb, fd_row(FD_MAPS + i + 1u).rgb, x - f32(i)));
}
fn fd_wrap(a: f32) -> f32 { return a - 6.2831853 * floor(a / 6.2831853 + 0.5); }
fn fd_rnd(p: vec2u, ray: u32, k: u32) -> f32 { return sn_01(sn_hash(i32(p.x), i32(p.y), i32(ray), k)); }

// The flow: 20 moments of a loop, 80 by ln r, 1024 round; a texel holds two rows of three cells, a density and a heat each, three bytes a number.
fn fd_cell(k: u32, j: u32, i: u32) -> vec2f {
  let t = fd_row(FD_FLOW + (k * 40u + j / 2u) * 342u + i / 3u); let v = (j % 2u) * 6u + (i % 3u) * 2u;
  let a = u32(t[v / 3u]) >> (8u * (v % 3u)); let w = v + 1u; let b = u32(t[w / 3u]) >> (8u * (w % 3u)); return vec2f(f32(a & 255u), f32(b & 255u));
}
fn fd_read(k: u32, y: f32, x0: f32) -> vec2f {
  let X = fract(x0) * 1024.0; let Y = clamp(y * 80.0 - 0.5, 0.0, 78.999); let i = min(u32(X), 1023u); let j = u32(Y); let a = X - floor(X); let b = Y - f32(j); let i2 = (i + 1u) % 1024u;
  return mix(mix(fd_cell(k, j, i), fd_cell(k, j, i2), a), mix(fd_cell(k, j + 1u, i), fd_cell(k, j + 1u, i2), a), b);
}
// One size: rings of width w in ln r, each running the stored loop on its own clock. Two overlap; sine and cosine weights keep the spread. A texel of the table: moment in the loop and way round, of two rings.
fn fd_ring(level: u32, mul: f32, lr: f32, ph: f32) -> vec2f {
  let head = fd_row(501u + level); let w = 0.5 / mul; let q = lr / w; let i = i32(floor(q)); let fr = q - f32(i); var o = vec2f(0.0);      // head: first ring's number, where its table begins, how many
  for (var a = 0; a < 2; a++) {
    var wr = cos(fr * 1.5707963); if (a == 1) { wr = sin(fr * 1.5707963); } if (wr < 0.01) { continue; }
    let id = f32(i + a); let u = (lr - id * w) * mul; let at = u32(clamp(id - head.x, 0.0, head.z - 1.0)) + u32(head.y); let two = fd_row(FD_RINGS + at / 2u); let own = select(two.zw, two.xy, at % 2u == 0u);
    let F = own.x; let k = min(u32(F), 19u); let k1 = (k + 1u) % 20u; let f = F - f32(k); let x = ph / 6.2831853 * mul + own.y; let s = exp(-1.5 * u) * 0.08; let y = u + 0.5;      // .08 orbits between two moments
    // The earlier moment carried forward, the later one back: eddies move, they never double.
    o += wr * (mix(fd_read(k, y, x - s * f), fd_read(k1, y, x + s * (1.0 - f)), f) - 112.0) / 28.0;
  }
  return o;
}
struct FdEddy { d: f32, s: f32, fine: f32 }
fn fd_eddies(lr: f32, ph: f32, lev: u32) -> FdEddy {
  // The eddies of a thin disc are no wider than it is thick: they start finer, and the small ones carry as much as the large, so that no size stands out.
  let small = fd.fine > 0.0; var o = fd_ring(0u, select(1.0, 2.0, small), lr, ph) * select(1.0, 0.5, small); var fine = 0.0;
  if (lev > 1u) { let e = fd_ring(1u, select(4.0, 7.0, small), lr, ph); o += e * select(vec2f(0.30, 0.34), vec2f(0.56), small); fine = e.x; }
  if (lev > 2u) { let e = fd_ring(2u, select(17.0, 29.0, small), lr, ph); o += e * select(vec2f(0.17, 0.20), vec2f(0.42), small); fine += select(0.55, 0.6, small) * e.x; }
  o *= select(select(select(1.0, 0.955, lev > 1u), 0.94, lev > 2u), select(1.2, 1.06, lev > 2u), small); return FdEddy(o.x, o.y, fine);
}

fn fd_pot(p: vec3f) -> f32 { let m2 = fd.q / (1.0 + fd.q); return -(1.0 - m2) / length(p) - m2 / length(p - vec3f(1.0, 0.0, 0.0)) - 0.5 * (sn_sq(p.x - m2) + sn_sq(p.y)); }
fn fd_grad(p: vec3f) -> vec3f { let m2 = fd.q / (1.0 + fd.q); let r = length(p); let s = length(p - vec3f(1.0, 0.0, 0.0)); let a = (1.0 - m2) / (r * r * r); let b = m2 / (s * s * s); return vec3f(a * p.x + b * (p.x - 1.0) - (p.x - m2), (a + b - 1.0) * p.y, (a + b) * p.z); }
fn fd_in_star(p: vec3f) -> bool { return p.x > fd.xl1 && fd_pot(p) < fd.pot0; }
// Where a ray meets the star; 1e9: nowhere.
fn fd_star(o: vec3f, d: vec3f) -> f32 {
  let R = 1.02 * (1.0 - fd.xl1); let c = o - vec3f(1.0, 0.0, 0.0); let b = dot(c, d); let e = c - d * b; let D = R * R - dot(e, e); if (D <= 0.0) { return 1e9; }
  let s = sqrt(D); let t0 = max(-b - s, 0.0); let t1 = -b + s; if (t1 <= 0.0) { return 1e9; } var lo = t0;
  for (var k = 1; k <= 40; k++) {
    let t = t0 + (t1 - t0) * f32(k) / 40.0;
    if (fd_in_star(o + d * t)) { var hi = t; for (var i = 0; i < 18; i++) { let m = 0.5 * (lo + hi); if (fd_in_star(o + d * m)) { hi = m; } else { lo = m; } } return hi; }
    lo = t;
  }
  return 1e9;
}
fn fd_shape(r: f32, ph: f32) -> FdShape {
  let x = r / fd.rd; let H = fd.hr * r * pow(x, 0.125); let waves = fd.wave > 0.0; let cs = cos(ph); let sn = sin(ph);
  let u = fract(2.0 * (ph - 0.9 + 3.1 * log(x) + select(0.30, 0.11, waves) * sn_noise(vec3f(3.1 * cs, 3.1 * sn, 5.0 * x), 301u)) / 6.2831853);        // two trailing arms raised by the other's tide: sharp front, slow fall
  var sh = 0.0;
  if (waves) { sh = fd.shock * sn_smooth(0.10, 0.55, x) * sn_smooth(1.12, 0.85, x) * 1.35 * sn_smooth(0.0, 0.20, u) * exp(-max(u - 0.10, 0.0) / 0.24) * (1.0 + 0.22 * sn_noise(vec3f(1.5 * cs, 1.5 * sn, 3.0 * x), 302u)); }
  else { sh = fd.shock * sn_smooth(0.16, 0.8, x) * (exp(-u / 0.16) * sn_smooth(0.0, 0.07, u) + 0.10 * exp(-(1.0 - u) / 0.03)); }
  let d = fd_wrap(ph - fd.phi); let g = fd.bulge * 0.75 * exp(-sn_sq(d / select(0.55, 1.25, d > 0.0))) * sn_smooth(0.60, 0.97, x); let m = fd.bulge * 0.35 * exp(-sn_sq(fd_wrap(d - 3.3) / 0.7)) * sn_smooth(0.7, 1.0, x);
  return FdShape(r * fd.warp * pow(x, 1.5) * sin(ph - fd.warp_at), max(H * (1.0 + select(0.45, 0.16, waves) * sh + g + m) * sqrt(max(1.0 - sn_smooth(0.90, 1.15, x) * select(1.0, 0.75, fd.soft > 0.0), 0.06)), 2e-7), sh, d);
}
// A magnetic white dwarf: its dipole takes the stream over along a stretch of its way. Each point of that stretch feeds the line through it, so the falling gas is a curtain. x: gas; y: how near.
fn fd_curtain(p: vec3f, r: f32) -> vec2f {
  let a = fd.mag_axis; let mu = dot(p, a) / r; let s2 = max(1.0 - mu * mu, 1e-6); let L = r / s2; if (L > 1.7 * fd.mag || L < 0.25 * fd.mag) { return vec2f(0.0, 9.0); }
  let e = normalize(cross(vec3f(0.0, 0.0, 1.0), a)); let f = cross(a, e); let ph = atan2(dot(p, f), dot(p, e)); var best = 1e9; var at = 0.0;
  for (var i = fd.mag0; i <= fd.mag1; i += 3.0) {
    let s = vec3f(fd_row(FD_PATH + 2u * u32(i)).xy, 0.0); let rs = length(s); let ms = dot(s, a) / rs; let Ls = rs / max(1.0 - ms * ms, 1e-6); let u = (L - Ls) / fd.mag; let v = fd_wrap(ph - atan2(dot(s, f), dot(s, e))) * 0.8; let D = u * u + v * v;
    if (D < best) { best = D; at = (i - fd.mag0) / (fd.mag1 - fd.mag0); }
  }
  let near = sqrt(best) / (fd.mag_w * (1.0 + 0.5 * at)); if (near > 3.5) { return vec2f(0.0, near); } let lr = log(r / fd.mag);
  let thread = sn_fbm(vec3f(at * 11.0, L / fd.mag * 9.0, 2.2), 661u, 5u, 0.66); let knot = sn_fbm(vec3f(at * 14.0, lr * 3.0 + fd.t * 5.0, ph * 4.0), 662u, 4u, 0.6); let pole = mix(fd.mag_s, 1.0, sn_smooth(-0.55, 0.45, mu));
  return vec2f(pole * exp(-sn_sq(near * (1.0 + 0.3 * sn_noise(vec3f(at * 5.0, ph * 3.0, 0.5), 663u)))) * exp(thread + (0.35 + 0.5 * sn_smooth(-2.5, 0.0, lr)) * knot - 0.6) * (0.35 + 1.1 * sin(3.14159265 * clamp(at * 0.9 + 0.08, 0.0, 1.0))), near);
}
// Thin gas also shines in the lines of hydrogen, which an opaque surface does not show: red, some blue-green and violet. f: their light over the rest.
fn fd_lines(c: vec3f, f: f32) -> vec3f { return c + fd.hydrogen * (dot(c, vec3f(0.2126, 0.7152, 0.0722)) * f); }
fn fd_shift(p: vec3f, r: f32, k: vec3f) -> f32 {
  let R = length(p); let F = max(1.0 - 2.0 * fd.m / R, 0.02); let be = sqrt(fd.m / max(r - 2.0 * fd.m, fd.m)); let er = p / R; let kr = dot(k, er); let kt = (k - er * kr) * sqrt(F); let kl = (kt + er * kr) / sqrt(kr * kr + dot(kt, kt));
  return sqrt(F) * sqrt(max(1.0 - be * be, 0.05)) / (1.0 - be * (-p.y * kl.x + p.x * kl.y) / r);
}
// The stream's gas beside its way (donor.h). fl: a place along it that rides with the gas; u: 0 at the star, 1 at the disc. x: gas; y: its unevenness.
fn fd_strand(fl: f32, side: f32, z: f32, u: f32, scale: f32) -> vec2f {
  let s = u32(fd.seed); let cy = side / scale; let pz = z / scale; let tn = sn_fbm(vec3f(fl * 16.0, cy * 42.0, pz * 42.0), s + 301u, 5u, 0.62); let tb = sn_noise(vec3f(fl * 7.0, 0.5, 0.5), s + 302u); let tm = sn_noise(vec3f(fl * 20.0, cy * 30.0, pz * 30.0), s + 304u); let wv = 0.010 * u * sn_noise(vec3f(fl * 9.0, 3.5, 0.5), s + 303u);
  let w = mix(0.036, 0.017, sn_smooth(0.0, 0.6, u)) * max(1.0 + 0.30 * tb * u + 0.22 * tm, 0.3); let rr = sqrt(sn_sq(cy - wv) + pz * pz * 1.2) / w; return vec2f(exp(-rr * rr * 1.4) * exp(1.1 * tn - 0.5) + 0.0035 * exp(-rr) * exp(0.8 * tn), tn);
}
fn fd_add(g: ptr<function, FdGas>, a: f32, c: vec3f) { (*g).a += a; (*g).s += c * a; }
// k: the way the light goes from here to the eye.
fn fd_gas(p: vec3f, k: vec3f) -> FdGas {
  var g = FdGas(0.0, vec3f(0.0), vec3f(0.0)); let r = length(p.xy); let rd = fd.rd; let ph = atan2(p.y, p.x); let x = r / rd;
  if (fd.tau > 0.0 && x < 1.32 && r > fd.rin * 0.8) {
    let S = fd_shape(r, ph); var zz = (p.z - S.z0) / S.H;
    if (abs(zz) < 6.2) {
      let lr = log(x); let pi = ph + fd.turn; let hz = zz * S.H / r; let e = fd_eddies(lr - 1.1 * abs(hz), pi - 0.25 * abs(hz) + select(0.0, 1.7, hz < 0.0) * sn_smooth(0.6, 1.0, x), fd.levels); let rim = sn_smooth(0.70, 1.0, x);
      let imp = exp(-sn_sq(S.d / 0.34) * select(0.45, 9.0, S.d < 0.0) - sn_sq((r - fd.ri) / (0.085 * rd)) - 0.16 * zz * zz);      // where the stream lands
      let lump = clamp(e.d, -2.6, 3.0); let Hl = 1.0 + fd.tex * (0.20 * lump) * (1.0 - 0.3 * rim) + 0.35 * imp * (1.0 + 0.5 * lump); zz /= max(Hl, 0.3);
      var edge = 1.0 - sn_smooth(0.90, 1.10, x * (1.0 - 0.050 * lump) - 0.08 * imp + 0.012 * zz * zz); if (fd.soft > 0.0) { edge = exp(-sn_sq(max(x * (1.0 - 0.022 * lump) - 0.05 * imp - 0.74, 0.0) / 0.165)) * sn_smooth(1.31, 1.16, x); }      // the rim thins out over a sixth of the radius; nothing tears it
      let body = exp(-0.5 * zz * zz) + 0.010 * fd.dtex * exp(-abs(zz) * 1.35 + 1.1 * e.fine) * sn_smooth(6.2, 4.0, abs(zz));      // gas, and a thin torn atmosphere held up by the field
      let rho = body * edge * sn_smooth(fd.rin * 0.97, fd.rin * 1.12, r) * exp(fd.tex * lump);
      if (rho > 1e-6) {
        let tau = fd.tau * min(pow(x, -0.75), 12.0); let al = 2.0 * tau / (2.5066 * S.H) * rho; let az = abs(zz); let up = tau * edge * exp(-0.5 * zz * zz) / (az * 0.7 + sqrt(0.12 * zz * zz + 0.64)) * 0.8 * exp(0.5 * fd.tex * lump);
        let f = clamp(-lr * (511.0 / 13.8155), 0.0, 510.999); let i = u32(f); let Te = mix(fd_row(FD_HEAT + i / 4u)[i % 4u], fd_row(FD_HEAT + (i + 1u) / 4u)[(i + 1u) % 4u], f - f32(i));
        var T = Te * pow(0.75 * (min(up, 2.2) + 0.6667), 0.25) * max(1.0 + fd.heat * clamp(e.s, -2.2, 3.2) + select(0.26, fd.wave, fd.wave > 0.0) * S.sh, 0.35);
        if (fd.lit > 0.0) {
          // Slopes that face the middle catch its light; past the thickest ring none do.
          let q = fd_eddies(lr - 0.0356272, pi, min(fd.levels, 2u)); let S1 = fd_shape(r * 0.965, ph); let rel = 1.25 * fd.tex * (lump - clamp(q.d, -2.6, 3.0)) + 7.0 * clamp(S.H / S1.H - 1.0 - 0.045, -0.1, 0.12); let away = 1.0 - 0.90 * sn_smooth(0.74, 1.02, x);
          T *= pow(max(clamp(1.0 + fd.lit * rel * away, 0.08, 2.0) * (1.0 - fd.lit * (1.0 - away)), 0.035), 0.25);
        }
        if (imp > 0.002) { T = pow(sn_sq(sn_sq(T)) + sn_sq(sn_sq(fd.spot * (1.0 + 0.10 * lump + 0.06 * e.fine))) * imp * sqrt(imp), 0.25); }
        var gf = 1.0; if (fd.bends > 0.0 && fd.m > 0.0) { gf = fd_shift(p, r, k); }
        var col = fd_glow(T * gf); if (fd.line > 0.0) { col = fd_lines(col, fd.line * sn_smooth(0.40, 0.03, up)); } fd_add(&g, al, col);
      }
    }
  }
  if (fd.mag > 0.0) {
    let R = length(p);
    if (R < 1.8 * fd.mag && R > fd.rwd * 0.98) { let c = fd_curtain(p, R).x; if (c > 0.002) { let y = R / fd.mag; fd_add(&g, fd.mag_a / fd.mag * c * pow(y, -1.7) / (1.0 + sn_sq(sn_sq(fd.rwd / R)) * 3.0), fd_lines(fd_glow(fd.mag_t * pow(y, -0.30)), 0.8 * fd.line * sn_smooth(0.10, 0.5, y))); } }
  }
  if (fd.spray > 0.0) {
    // Splash: gas thrown up at the rim is on tilted orbits, so its height is A sin(angle since it was thrown): arcs that rise, thin out and rain back half a turn on.
    let d = fd_wrap(ph - fd.phi);
    if (d > -0.10 && d < 1.9 && abs(p.z) < 0.40 * r) {
      let A = abs(p.z) / (r * sin(max(d, 0.0) + 0.16)); let k0 = exp(-A / 0.075 - d * 1.05 - sn_sq((r - fd.ri * (1.0 - 0.05 * d)) / (0.075 * rd * (1.0 + 0.7 * d)))) * sn_smooth(-0.07, 0.01, d);
      if (k0 > 0.003) {
        let born = fd.born - d; let c = vec3f(born * 6.0, p.z / rd * 15.0 + born * 1.7, r / rd * 13.0); let n = sn_fbm(c + sn_noise3(c * 0.6, 433u) * 0.55, 431u, 4u, 0.66); let big = sn_noise(vec3f(born * 2.2, p.z / rd * 5.0, 3.3), 436u);
        fd_add(&g, fd.spray * k0 * exp(1.5 * n + 0.8 * big - 0.9), fd_lines(fd_glow(fd.spot * (0.80 + 0.07 * n) * exp(-0.42 * d - 0.5 * A)), 1.6 * fd.line));
      }
    }
  }
  if (fd.st_tau > 0.0 && abs(p.z) < 0.16 && p.x > -0.3 && p.x < 1.02 && p.y > -0.4 && p.y < 0.3) {
    // The stream: one torn body in a thin haze, wide where it lifts off the star. Its lumps go by (time of flight - time), so they ride along and nothing is remembered.
    let at = vec2u(clamp(vec2f((p.x + 0.3) / 1.3, (p.y + 0.4) / 0.7) * f32(FD_NETS), vec2f(0.0), vec2f(f32(FD_NETS) - 1.0))); let cell = at.y * FD_NETS + at.x; let n = i32(fd_row(FD_NEAR + cell / 4u)[cell % 4u]); let last = i32(fd.path) - 1;
    if (n >= 0) {
      var best = 1e9; var kb = n; var a = vec4f(0.0);
      for (var q = max(n - 5, 0); q <= min(n + 5, last); q++) { let w = fd_row(FD_PATH + 2u * u32(q)); let D = sn_sq(p.x - w.x) + sn_sq(p.y - w.y); if (D < best) { best = D; kb = q; a = w; } }
      let v = length(a.zw) + 1e-6; let side = ((p.x - a.x) * -a.w + (p.y - a.y) * a.z) / v; let along = ((p.x - a.x) * a.z + (p.y - a.y) * a.w) / v;
      if (kb > 0 && kb < last) {
        let L = f32(kb) / f32(last); let tf = fd_row(FD_PATH + 2u * u32(kb) + 1u).x + along / max(v, 0.25) - fd.t; var amp = sn_smooth(0.70, 0.93, x); if (fd.mag > 0.0) { amp = sn_smooth(0.52 * fd.mag, 1.05 * fd.mag, r); }      // it ploughs into the rim and is lost there
        if (amp > 0.0) {
          let sc = fd.st_w / 0.036; let d = fd_strand(tf * 0.55 / sc, side, p.z, min(L * 1.15, 1.0), sc); let al = amp * fd.st_tau / fd.st_w * d.x * mix(1.5, 0.75, L) * min(1.4, 0.3 / v + 0.3);
          if (al > 1e-4) { let T = mix(fd.t2 * 1.02, fd.st_t, sn_smooth(0.05, 0.9, L)) * (1.0 + 0.05 * d.y); fd_add(&g, al, fd_lines(fd_glow(pow(sn_sq(sn_sq(T)) + fd.st_lit / (r * r) * exp(-1.4 * max(1.0 + 0.5 * d.y, 0.0)), 0.25)), 1.2 * fd.line * sn_smooth(0.0, 0.4, L))); }      // the disc's light, weaker deeper in the lumps
        }
      }
    }
  }
  if (fd.wind > 0.0) {
    // Hot gas lifted off the disc, seen by the light of its middle that it scatters.
    let R = sqrt(dot(p, p) + 4e-4); let mu = abs(p.z) / R; let op = r / (abs(p.z) + 0.06 * rd); let q = sn_smooth(0.10, 0.4, mu) * sn_smooth(0.12, 0.55, op);
    if (q > 1e-3 && R < 1.6) {
      let pw = ph + fd.turn - 1.2 * log(R); let n = sn_fbm(vec3f(cos(pw) * op * 2.2, sin(pw) * op * 2.2, 1.2 * log(R) - fd.t6), 451u, 3u, 0.62); let a = fd.wind * q * exp(0.95 * n) * sn_sq(0.12 / (R + 0.05)) * 6.0;
      g.a += a; g.j += fd.inner * (a * 2.0 * mu / (R * R) * 0.0063326);
    }
  }
  return g;
}
fn fd_stride(p: vec3f, d: vec3f) -> f32 {
  let r = length(p.xy); let rd = fd.rd; let x = r / rd; let H = fd.hr * max(r, fd.rin) * pow(min(max(x, 1e-7), 1.2), 0.125); let top = 5.2 * H * (1.0 + 1.1 * fd.bulge * sn_smooth(0.6, 0.95, x)) + abs(fd.warp) * r * pow(min(x, 1.3), 1.5); var h = 0.2; let az = abs(p.z); let dz = abs(d.z);
  if (x > 1.32) { h = min(h, max(0.6 * (r - 1.31 * rd), 0.010)); }
  else if (fd.tau > 0.0 && r > fd.rin * 0.8) { if (az > top) { h = min(h, max((az - top) / (dz + 0.12), 0.4 * H)); } else { h = min(h, 0.26 * fd.stride * H * (1.0 - 0.55 * sn_smooth(0.78, 0.98, x)) / (dz + 0.20)); } }
  else { h = min(h, max(0.35 * fd.rin, 0.5 * az)); }
  if (fd.st_tau > 0.0 && p.x > -0.25 && p.x < 1.0 && p.y > -0.35 && p.y < 0.3) { if (az > 3.2 * fd.st_w) { h = min(h, max((az - 3.0 * fd.st_w) / (dz + 0.1), 0.008)); } else { h = min(h, max(0.13 * fd.st_w, 0.0022) + select(0.0, 0.006, x < 0.8)); } }
  if (fd.mag > 0.0) { let R = length(p); if (R < 1.8 * fd.mag) { h = min(h, max(0.045 * R, 0.10 * fd.rwd)); } else { h = min(h, 0.6 * (R - 1.75 * fd.mag)); } }
  if (fd.wind > 0.0) { h = min(h, 0.03 + 0.08 * length(p)); }
  if (fd.spray > 0.0 && x > 0.7 && x < 1.35 && az < 0.3 && abs(fd_wrap(atan2(p.y, p.x) - fd.phi) - 0.8) < 1.15) { h = min(h, 0.013); }
  return h;
}

// The star's own surface: flux, mottle of the heat it takes, share of spots, from a map made once (feeding-skin.ts), with sizes finer than the map added where a pixel can show them; and the heat the disc and its middle send it.
fn fd_skin_cell(j: u32, i: u32) -> vec3f { let n = j * 1024u + i; let v = u32(fd_row(FD_SKIN + n / 4u)[n % 4u]); return vec3f(f32(v & 255u), f32((v >> 8u) & 255u), f32((v >> 16u) & 255u)) / vec3f(102.0, 102.0, 255.0); }
fn fd_skin(n: vec3f) -> vec3f {
  let v = clamp((asin(clamp(n.z, -1.0, 1.0)) / 3.14159265 + 0.5) * 512.0 - 0.5, 0.0, 510.999); let u = fract((atan2(n.y, n.x) / 6.2831853 + 0.5) - 0.5 / 1024.0) * 1024.0; let j = u32(v); let i = min(u32(u), 1023u); let i2 = (i + 1u) % 1024u; let fu = u - floor(u);
  let c = mix(mix(fd_skin_cell(j, i), fd_skin_cell(j, i2), fu), mix(fd_skin_cell(j + 1u, i), fd_skin_cell(j + 1u, i2), fu), v - f32(j)); return vec3f(c.x * c.x, c.y, c.z);
}
fn fd_warm(n: vec3f) -> f32 {
  let v = clamp((n.z * 0.5 + 0.5) * 128.0 - 0.5, 0.0, 126.999); let u = fract((atan2(n.y, n.x) / 6.2831853 + 0.5) - 0.5 / 256.0) * 256.0; let j = u32(v); let i = min(u32(u), 255u); let i2 = (i + 1u) % 256u; let a = j * 256u; let b = a + 256u;
  return mix(mix(fd_row(FD_WARM + (a + i) / 4u)[(a + i) % 4u], fd_row(FD_WARM + (a + i2) / 4u)[(a + i2) % 4u], u - floor(u)), mix(fd_row(FD_WARM + (b + i) / 4u)[(b + i) % 4u], fd_row(FD_WARM + (b + i2) / 4u)[(b + i2) % 4u], u - floor(u)), v - f32(j));
}
fn fd_star_light(p: vec3f, d: vec3f, foot0: f32) -> vec3f {
  let g = fd_grad(p); let gl = length(g); let mu = max(-dot(g, d) / gl, 0.0); let X = p - vec3f(1.0, 0.0, 0.0); let n = normalize(X); let foot = foot0 / length(X); let s = u32(fd.seed); var k = fd_skin(n);
  var mid = 0.0; var am = 0.075; var fr = 95.0;      // sizes between the big cells and the granules: each joins when a pixel can show it
  for (var o = 0u; o < 5u; o++) { let seen = sn_smooth(0.45, 0.12, foot * fr); if (seen > 0.0) { mid += seen * am * sn_noise(n * fr + vec3f(f32(o) * 7.1, 0.0, 0.0) + sn_noise3(n * (fr * 0.45), s + 55u) * 0.5, s + 50u + o); } fr *= 1.9; am *= 0.88; }
  mid *= sn_smooth(0.0010, 0.0005, foot); k.x *= max(1.0 + mid * (1.0 - 0.5 * k.z), 0.4); k.y *= 1.0 + 0.8 * mid;
  let own = sn_sq(sn_sq(fd.t2)) * max(k.x, 0.02); let warm = fd_warm(n) * max(k.y, 0.15); let T4 = own + warm; let ld = mix(0.70, 0.45, sn_sq(warm / T4));
  return fd_glow(pow(T4, 0.25)) * ((1.0 - ld * (1.0 - mu)) / (1.0 - ld / 3.0));
}
// One ray. o, d: from where and which way, on the pair's axes. pix: angle of a pixel.
fn fd_ray(o: vec3f, d: vec3f, pix: f32, id: vec2u, ray: u32) -> FdSeen {
  var c = vec3f(0.0); var tr = 1.0; var met = 0.0; let rim = 220.0 * fd.m; let bend = fd.bends > 0.0 && fd.m > 0.0; var what = 0; var td = fd_star(o, d); if (td < 1e8) { what = 1; } let curved = bend && length(cross(o, d)) < rim * 0.9;
  let B = dot(o, d); let e = o - d * B; let ee = dot(e, e);
  if (fd.rwd > 0.0) { let D = fd.rwd * fd.rwd - ee; if (D > 0.0) { let h = -B - sqrt(D); if (h > 0.0 && h < td) { td = h; what = 2; } } }
  let R0 = 1.65; let D = R0 * R0 - ee; var p = o; var run = 0.0; let inside = D > 0.0 && -B + sqrt(max(D, 0.0)) > 0.0; if (inside) { run = max(-B - sqrt(D), 0.0); p = o + d * run; }
  var v = d; var K = 0.0; var deep = false; var fell = false;
  if (inside) {
    for (var k = 0u; k < 1600u && tr > 0.004; k++) {
      let r = length(p); if ((r > R0 + 0.01 && dot(p, v) > 0.0) || run >= td) { break; } var h = fd_stride(p, v);
      if (fs.radius > 0.0 && r < 60.0 * fs.radius) { h = min(h, fs_stride(p / fs.radius) * fs.radius); }
      if (bend) {
        if (r < rim) {
          if (!deep) { deep = true; let q = sqrt(1.0 - 2.0 * fd.m / r); let er = p / r; let vr = dot(v, er); v = er * vr + (v - er * vr) / q; let L = cross(p, v); K = -3.0 * fd.m * dot(L, L); if (r < rim * 0.5 || dot(p, v) < 0.0) { td = 1e9; what = 0; } }
          if (fs.radius <= 0.0 && r < 2.03 * fd.m) { fell = true; break; } h = min(h, 0.09 * r);
        } else if (deep) { v = normalize(v); deep = false; K = 0.0; let q = fd_star(p, v); if (q < 1e8) { td = run + q; what = 1; } }
        else if (curved) { h = min(h, max((r - rim) * 0.9, 0.2 * rim)); }
      }
      h = min(h, td - run + 1e-6); if (k == 0u) { h *= fd_rnd(id, ray, 3u) * 0.9 + 0.1; } let j = fd_rnd(id, ray, 9u + k); var pm = p + v * (h * j); let from_p = p; let from_v = v; var part = 1.0;
      if (deep) { var r2 = dot(p, p); let a1 = p * (K / (r2 * r2 * sqrt(r2))); let mid = p + v * (0.5 * h) + a1 * (0.125 * h * h); r2 = dot(mid, mid); let a2 = mid * (K / (r2 * r2 * sqrt(r2))); pm += a1 * (0.5 * h * h * j * j); p += v * h + a2 * (0.5 * h * h); v += a2 * h; } else { p += v * h; }
      if (fs.radius > 0.0 && dot(p, p) < fs.radius * fs.radius && dot(from_p, from_p) >= fs.radius * fs.radius) {
        // Through the star's skin: where, on the cubic between both ends.
        var lo = 0.0; var hi = 1.0; var X = p;
        for (var i = 0; i < 18; i++) { let z = 0.5 * (lo + hi); let z2 = z * z; let z3 = z2 * z; let A = 2.0 * z3 - 3.0 * z2 + 1.0; X = from_p * A + from_v * ((z3 - 2.0 * z2 + z) * h) + p * (1.0 - A) + v * ((z3 - z2) * h); if (dot(X, X) < fs.radius * fs.radius) { hi = z; } else { lo = z; } }
        part = hi; p = normalize(X) * fs.radius; pm = mix(from_p, p, j); h *= part; what = 3;
      }
      run += h; var g = fd_gas(pm, -v);
      if (fs.radius > 0.0) { let q = pm / fs.radius; let rq = max(length(q), 1.0001); if (rq < 1.3 * max(fs.rin, fs.swell * 9.0)) { let f = fs_gas(q, rq, -normalize(v)); g.a += f.a / fs.radius; g.s += f.s / fs.radius; g.j += f.j / fs.radius; } }
      if (g.a > 0.0) { var dl = h; if (deep) { dl *= length(v); } let x = exp(-min(g.a * dl, 60.0)); c += (g.s + g.j) * (tr * (1.0 - x) / g.a); tr *= x; if (met == 0.0 && tr < 0.98) { met = run; } }
      if (what == 3) { break; }
    }
  }
  if (tr > 0.004 && !fell) {
    if (what == 3) { c += fs_skin(p / fs.radius, v) * tr; if (met == 0.0) { met = run; } tr = 0.0; }
    if (deep) { v = normalize(v); }
    if (what == 1 && td < 1e8) { var q = o + d * td; if (bend) { q = p + v * (td - run); } c += fd_star_light(q, v, td * pix * 0.5) * tr; if (met == 0.0) { met = td; } tr = 0.0; }
    else if (what == 2) {
      let q = o + d * td; let mu = max(-dot(q, d) / fd.rwd, 0.0); var Tw = fd.twd;
      if (fd.mag > 0.0) { let k = fd_curtain(q, fd.rwd); Tw = pow(sn_sq(sn_sq(Tw)) + sn_sq(sn_sq(fd.mag_t * 6.0)) * min(k.x, 2.0) + sn_sq(sn_sq(fd.mag_t * 2.2)) * exp(-max(k.y - 1.0, 0.0) * 0.35) * f32(k.y < 8.9), 0.25); }
      c += fd_glow(Tw) * (tr * (1.0 - 0.3 * (1.0 - mu)) / 0.9); if (met == 0.0) { met = td; } tr = 0.0;
    }
  } else { tr = 0.0; }
  return FdSeen(c, tr, met);
}
// Rows 0 to 2: the pair's axes on the view's (w: rows of the two balls, then the distance between them, km), row 504: the eye from the eater, in that distance; w: rays a pixel's side.
fn fd_here(b: Ball) -> bool { let a = fd_row(0u).w; return a >= 0.0 && (f32(b.id) == a || f32(b.id) == fd_row(1u).w) && fd_row(504u).w > 0.0; }
fn fd_look(p: vec2f, d: vec3f, ahead: bool, id: vec2u) -> FdSeen {
  fd_load(); let ax = fd_row(0u); let ay = fd_row(1u); let az = fd_row(2u); let eye = fd_row(504u); var all_of = FdSeen(vec3f(0.0), 0.0, 0.0); var met = 0.0; let side = u32(eye.w); let count = side * side;
  for (var i = 0u; i < count; i++) {
    let o = (vec2f(f32(i % side) + fd_rnd(id, i, 1u), f32(i / side) + fd_rnd(id, i, 2u)) / f32(side) - 0.5) / view.focal; var way = d; if (ahead) { way = normalize(vec3f(p + o, -1.0)); }
    let seen = fd_ray(eye.xyz, normalize(vec3f(dot(way, ax.xyz), dot(way, ay.xyz), dot(way, az.xyz))), 1.0 / view.focal, id, i);
    all_of.light += seen.light; all_of.through += seen.through; if (seen.dist > 0.0) { all_of.dist += seen.dist * az.w; met += 1.0; }
  }
  return FdSeen(all_of.light / f32(count), all_of.through / f32(count), all_of.dist / max(met, 1.0));
}
