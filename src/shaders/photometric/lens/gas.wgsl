// Gas that feeds a hole, marched along the light's own path, outside the horizon and inside (relativity study, gas.py: gasmove, body, tap, gasnu, march), line by line. After fall.wgsl, whose rows it takes. Numbers: src/photometric/lens/gas.ts.
// Exact: light paths, the gas's frequency on every step, optical depth, the ways of the gas: circles outside the innermost steady orbit, inside it a free plunge. Made up: grey light, the temperature law, all structure.
struct Gas {
  hole: vec4f,     // spin, innermost steady radius, energy and turning of what plunges
  disc: vec4f,     // outer radius, thickness, opacity straight down at its brightest radius, temperature there, K
  flow: vec4f,     // life of the structure, its drift inwards, 1: with colour and beaming of the eye's own motion, how far the eye's own frequency is the measure
  tab: vec4f,      // ln of the plunge table's first radius, and of its last; its rows; the eye's own time
}
const GAS_A = 1024; const GAS_Y = 1536; const GAS_U = 9; const GAS_TURN = 12.0;   // one tile of structure: round the hole, along ln r, up and down
// One number of the tile and its four coarser copies, two half floats in a word, behind the plunge table: time and azimuth since the edge.
fn gas_word(o: i32) -> f32 { let w = unpack2x16float(gas_store[u32(gas.tab.z) * 2u + u32(o >> 1u)]); return select(w.x, w.y, (o & 1) == 1); }
fn gas_plunge(i: i32) -> vec2f { return vec2f(bitcast<f32>(gas_store[2 * i]), bitcast<f32>(gas_store[2 * i + 1])); }
fn gas_wrap(i: i32, n: i32) -> i32 { return ((i % n) + n) % n; }
fn gas_level(A: f32, y: f32, u: f32, k: i32) -> f32 {
  var o = 0; var w = GAS_A; var h = GAS_Y; for (var q = 0; q < k; q++) { o += GAS_U * w * h; w /= 2; h /= 2; }
  let x = fract(A) * f32(w) - 0.5; let yy = fract(y / GAS_TURN) * f32(h) - 0.5; let z = clamp((u / 8.0 + 0.5) * f32(GAS_U - 1), 0.0, f32(GAS_U) - 1.001); let i = i32(floor(x)); let j = i32(floor(yy)); let l = i32(z); let fx = x - floor(x); let fy = yy - floor(yy); let fz = z - f32(l);
  let i0 = gas_wrap(i, w); let i1 = gas_wrap(i + 1, w); let j0 = gas_wrap(j, h) * w; let j1 = gas_wrap(j + 1, h) * w; var s = 0.0;
  for (var q = 0; q < 2; q++) { let b = o + (l + q) * w * h; s += select(1.0 - fz, fz, q == 1) * mix(mix(gas_word(b + j0 + i0), gas_word(b + j0 + i1), fx), mix(gas_word(b + j1 + i0), gas_word(b + j1 + i1), fx), fy); }
  return s;
}
fn gas_tap(A: f32, y: f32, u: f32, lev: f32) -> f32 { let k = min(i32(lev), 4); let f = lev - f32(k); let b = gas_level(A, y, u, k); if (k == 4 || f < 0.02) { return b; } return mix(b, gas_level(A, y, u, k + 1), f); }
// Opacity for a unit of length, and temperature. px: size of the smallest wanted detail.
fn gas_body(r: f32, z: f32, ph0: f32, t: f32, px: f32) -> vec2f {
  let a = gas.hole.x; let ri = gas.hole.y; let rout = gas.disc.x; let life = gas.flow.x; let lr = log(r); let beyond = r > ri;
  let H0 = gas.disc.y * r * select(sqrt(r / ri), 1.0, beyond) * (1.0 + 0.35 * min(r / 12.0, 1.0)); let u = z / H0; if (abs(u) > 4.0 || r > rout * 1.3) { return vec2f(0.0); }
  var t0 = t; var rl = r; var dr = lr - log(ri); var ph = ph0;
  if (!beyond) { let n = gas.tab.z; let x = (lr - gas.tab.x) / (gas.tab.y - gas.tab.x) * (n - 1.0); let i = clamp(i32(x), 0, i32(n) - 2); let e = mix(gas_plunge(i), gas_plunge(i + 1), clamp(x - f32(i), 0.0, 1.0)); t0 = t - e.x; ph -= e.y; rl = ri; dr = 0.0; }
  let om = 1.0 / (pow(rl, 1.5) + a); var dens = 0.0; let lev = log2(max(px / r * f32(GAS_A) / 6.283 * 1.5, 1.0));
  for (var k = 0; k < 2; k++) {
    let q = t0 / life + 0.5 * f32(k); let n = floor(q); let age = (q - n - 0.5) * life; let w0 = sin(3.14159265 * (q - n)); let w = w0 * w0; if (w < 1e-3) { continue; }
    let turned = ph - om * age; let s = n * 2.0 + f32(k); let sp = 0.5 + 0.5 * cos(2.0 * turned + 5.2 * dr);   // two loose waves of shocked gas
    dens += w * gas_tap((turned - 1.9 * dr) / 6.28318531 + fract(0.381966 * s), dr * 3.2 + gas.flow.y * t0 + 4.7 * s, u, lev) * (0.55 + 0.9 * sp * sp);
  }
  let puff = 1.0 + 0.5 * (min(dens, 3.0) - 0.8); let v = u / max(puff, 0.3); let prof = exp(-0.5 * v * v) + 0.02 * exp(-abs(v)); let edge = 1.0 / (1.0 + exp((r - rout * 0.80) / (rout * 0.075)));
  let s = select(pow(r / ri, 1.1), pow(r / ri, -0.6), beyond); let heats = select(0.75 * pow(r / ri, -0.12), pow(r / ri, -0.42) * (1.0 - 0.25 * exp(-(r / ri - 1.0) * 1.2)), beyond);
  return vec2f(dens * prof * edge * s / (2.5 * H0), gas.disc.w * heats * (0.66 + 0.34 * sqrt(min(dens, 4.0))));
}
// Frequency the gas at r, cos theta = c measures for light of energy E and turning L. v: backwards du/dMino; k: (P + r') / Delta. Regular through the horizon.
fn gas_nu(r: f32, c: f32, v: f32, k: f32, E: f32, pc: f32, L: f32) -> f32 {
  let a = gas.hole.x; var Eg = gas.hole.z; var Lg = gas.hole.w; var Ag = 0.0;
  if (r > gas.hole.y) { let w = pow(r, -1.5); let q = 1.0 / sqrt(1.0 - 3.0 / r + 2.0 * a * w); Eg = (1.0 - 2.0 / r + a * w) * q; Lg = sqrt(r) * (1.0 - 2.0 * a * w + a * a / (r * r)) * q; Ag = Eg * (r * r + a * a) - a * Lg; }
  else { let P = Eg * (r * r + a * a) - a * Lg; let e = a * Eg - Lg; Ag = P + sqrt(max(P * P - (r * r - 2.0 * r + a * a) * (e * e + r * r), 0.0)); }
  let s2 = max(1.0 - c * c, 1e-6); let Al = E * r * r + pc - v * r * r; let e = a * Eg - Lg; return ((Al * (e * e + r * r) / Ag + k * Ag) * 0.5 - (L - a * E * s2) * (Lg - a * Eg * s2) / s2) / (r * r + a * a * c * c);
}
fn gas_bl(u: f32, v: f32, E: f32, pc: f32, K: f32, A2: f32) -> f32 { let p = E + pc * u * u; if (v > 0.0) { return K * u * u / (p + v); } return (p - v) / (1.0 - 2.0 * u + A2 * u * u); }
fn gas_tm(u: f32, v: f32, k: f32, E: f32, L: f32, a: f32, z: f32) -> f32 { let r2 = 1.0 / (u * u); return a * (L - a * E * (1.0 - z * z)) + (r2 + a * a) * k + v * r2; }
fn her3(p: vec3f, dp: vec3f, q: vec3f, dq: vec3f, h: f32, t: f32) -> vec3f { return vec3f(hermite1(p.x, dp.x, q.x, dq.x, h, t), hermite1(p.y, dp.y, q.y, dq.y, h, t), hermite1(p.z, dp.z, q.z, dq.z, h, t)); }
struct Fed { dir: vec3f, E: f32, light: vec3f, clear: f32 }   // E 0: no sky behind
// hole_view with gas on the way. `heat(T)`: light of a black body in the bands in use. pix: a pixel's width; jit: chance of this ray.
fn fed_view(d: vec3f, c: Hole, pix: f32, jit: f32) -> Fed {
  let E = c.e.w + dot(c.e.xyz, d); let L = c.l.w + dot(c.l.xyz, d); let td = c.t.w + dot(c.t.xyz, d); let rr = c.r.w + dot(c.r.xyz, d); let a = c.at.w; let A2 = a * a; let sn = c.at.y; let cs = c.at.z; let cp = c.way.x; let sp = c.way.y; let uh = c.way.z;
  var dark = E <= 0.0; var stuck = false; let f1 = L / sn; let w0 = a * E * sn - f1; let K = td * td + w0 * w0; let q = K + 2.0 * a * E * L - A2 * E * E; let eta = K - (L - a * E) * (L - a * E); let c1 = A2 * E * E - q; let pc = E * A2 - a * L;
  // it can not have come through the horizon at all. Light with E <= 0 can: it left gas just outside a spinning hole
  var u = c.at.x; let u0 = u; if (u > uh && E + pc * uh * uh <= 0.0) { dark = true; stuck = true; }
  var v = rr * u * u; var n = vec3f(sn * cp, sn * sp, cs); var m = -vec3f(td * cs * cp - f1 * sp, td * cs * sp + f1 * cp, -td * sn); var ph = 0.0; var t = gas.tab.w; var Tr = 1.0; var path = 0.0; let uo = 1.0 / (gas.disc.x * 1.35); var light = vec3f(0.0);
  let colour = gas.flow.z; let floor_ = max(E * (1.0 - gas.flow.w) + gas.flow.w, 1e-9);
  for (var i = 0; i < 400; i++) {
    let h = 2.0 / c.way.w / sqrt(E * E / (1.0 + u * u) + q / 4.0 + 4.5 * K * u + 1e-12);
    let a_1 = u * (c1 + 3.0 * K * u - 2.0 * A2 * eta * u * u); var f_1 = -(q + 2.0 * A2 * E * E * n.z * n.z) * n; f_1.z += A2 * E * E * n.z;
    let ua = u + 0.5 * h * (v + 0.25 * h * a_1); let na = n + 0.5 * h * (m + 0.25 * h * f_1);
    let a_2 = ua * (c1 + 3.0 * K * ua - 2.0 * A2 * eta * ua * ua); var f_2 = -(q + 2.0 * A2 * E * E * na.z * na.z) * na; f_2.z += A2 * E * E * na.z;
    let ub = u + h * (v + 0.5 * h * a_2); let nb = n + h * (m + 0.5 * h * f_2);
    let a_3 = ub * (c1 + 3.0 * K * ub - 2.0 * A2 * eta * ub * ub); var f_3 = -(q + 2.0 * A2 * E * E * nb.z * nb.z) * nb; f_3.z += A2 * E * E * nb.z;
    var u1 = u + h * (v + h / 6.0 * (a_1 + 2.0 * a_2)); var v1 = v + h / 6.0 * (a_1 + 4.0 * a_2 + a_3); let end = u1 <= 0.0; var g = h;
    if (end) {
      var w = u / (u - u1); let A = h * v; let B = 3.0 * (u1 - u) - h * (2.0 * v + v1); let C = 2.0 * (u - u1) + h * (v + v1);
      for (var j = 0; j < 4; j++) { w -= (u + w * (A + w * (B + w * C))) / (A + w * (2.0 * B + 3.0 * w * C)); }
      g = h * w; u1 = 0.0; v1 = -E;
    }
    let n1 = n + h * (m + h / 6.0 * (f_1 + 2.0 * f_2)); let m1 = m + h / 6.0 * (f_1 + 4.0 * f_2 + f_3);
    let um = 0.5 * (u + u1) + g / 8.0 * (v - v1); let vm = 1.5 * (u1 - u) / g - 0.25 * (v + v1); let d0 = gas_bl(u, -v, E, pc, K, A2); let dm = gas_bl(um, -vm, E, pc, K, A2); let d1 = gas_bl(u1, -v1, E, pc, K, A2); let dph = -g / 6.0 * a * (d0 + 4.0 * dm + d1 - 6.0 * E);
    if (Tr > 1e-4 && max(u, u1) > uo && !end) {
      let hz = gas.disc.y * 1.25 * 5.0;
      if (min(abs(n.z), abs(n1.z)) < hz || n.z * n1.z < 0.0) {
        // the part of the step inside the slab |cos| < hz
        var fa = 0.0; var fb = 1.0; if (abs(n.z) > hz) { fa = (abs(n.z) - hz) / max(abs(n.z) - select(-n1.z, n1.z, n.z > 0.0), 1e-12); } if (abs(n1.z) > hz) { fb = 1.0 - (abs(n1.z) - hz) / max(abs(n1.z) - select(-n.z, n.z, n1.z > 0.0), 1e-12); }
        if (stuck && u > uh && u1 < uh) { fb = min(fb, (u - uh) / (u - u1) * 0.999); }
        fb = max(fb, fa); let many = 1 + i32(min(abs(n1.z - n.z) * (fb - fa) / (gas.disc.y * 0.22) + abs(u1 - u) / max(u, u1) * 9.0 * (fb - fa) + sqrt(q) * h * (fb - fa) * 5.0, 40.0)); let dw = (fb - fa) / f32(many);
        for (var j = 0; j < many; j++) {
          let w = fa + (f32(j) + jit) * dw; let uu = hermite1(u, v, u1, v1, h, w); if (uu <= uo) { continue; }
          let r = 1.0 / uu; let P = her3(n, m, n1, m1, h, w); let vv = v + (v1 - v) * w; let k0 = gas_bl(uu, -vv, E, pc, K, A2); let tt = t - w * h * 0.5 * (gas_tm(u, -v, d0, E, L, a, n.z) + gas_tm(uu, -vv, k0, E, L, a, P.z));
          let b = gas_body(r, P.z * r, atan2(P.y, P.x) + ph + dph * w, tt, max((path + abs(1.0 / u - r)) * pix, r * 0.001)); if (b.x <= 0.0) { continue; }
          let nu = gas_nu(r, P.z, vv, k0, E, pc, L); if (nu <= 0.0) { continue; }
          let x = b.x * gas.disc.z * nu * (r * r + A2 * P.z * P.z) * h * dw; let fr = select(x, 1.0 - exp(-min(x, 80.0)), x > 1e-4); let gs = floor_ / nu;
          light += Tr * fr * heat(b.y * gs * pow(1.0 / floor_, colour)); Tr *= 1.0 - fr;
        }
      }
    }
    if (!end) { if (max(u, u1) > uo * 0.5) { t -= g / 6.0 * (gas_tm(u, -v, d0, E, L, a, n.z) + 4.0 * gas_tm(um, -vm, dm, E, L, a, na.z) + gas_tm(u1, -v1, d1, E, L, a, n1.z)); } path += abs(1.0 / u - 1.0 / u1); }
    ph += dph;
    if (end) { if (dark) { return Fed(d, 0.0, light, Tr); } let o = her3(n, m, n1, m1, h, g / h); let co = cos(ph); let si = sin(ph); return Fed(normalize(vec3f(co * o.x - si * o.y, si * o.x + co * o.y, o.z)), E, light, Tr); }
    u = u1; v = v1; n = n1; m = m1;
    if ((v > 0.0 && u >= uh) || (stuck && u0 > uh && u < uh * (1.0 + 2e-4)) || u > 1e5 || Tr < 1e-4) { break; }
  }
  return Fed(d, 0.0, light, 0.0);
}
