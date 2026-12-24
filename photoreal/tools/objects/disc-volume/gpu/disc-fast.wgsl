// Appended to disc-march.wgsl. The same bent ray through the baked volume, as one flat loop: every turn of it is one sample for every ray, whatever piece
// of the path it is on. P.s0.z is the optical depth a step may add blindly on entering. Between two samples density is an exponential and the source a straight line, both summed exactly, so steps may be long.
@group(0) @binding(13) var gas: texture_3d<f32>;               // the volume, and its two coarser levels
@group(0) @binding(14) var gas1: texture_3d<f32>;
@group(0) @binding(15) var gas2: texture_3d<f32>;
struct See { rate: f32, c: vec3f, q: f32, H: f32, tp: f32, r: f32 };

fn look(s: Pt, foot: f32, back: f32, lam: f32, ef: f32) -> See {
  var o: See; let a = P.g1.z; let Rc = s.r * sqrt(max(1.0 - s.n.z * s.n.z, 1e-9)); let lR = log(max(Rc, P.g1.x)); o.r = s.r; let w = row(lR); o.H = exp(w.a.y); let q = s.r * s.n.z / o.H; o.q = abs(q); o.tp = 0.0; let v = (lR - P.m0.x) / (P.m0.y - P.m0.x);
  if (v >= 1.0 || s.r < P.g1.x) { o.tp = 5.0; return o; }
  let ph = atan2(s.n.y, s.n.x) + s.psi + (back - P.bx.w - P.x0.z) / (Rc * sqrt(Rc) + a); let dim = vec2f(textureDimensions(top)); o.tp = textureLoad(top, vec2i(vec2f(fract(ph / TP), clamp(v, 0.0, 0.9999)) * dim), select(1, 0, q > 0.0), 0).x;
  if (o.q >= 5.0 || o.q > o.tp + 0.3) { return o; }
  let at = vec3f((ph + P.m0.z * (lR - P.m0.x)) / TP, v, 0.5 * clamp(q, -REACH, REACH) / REACH + 0.5); let lv = foot / s.r * f32(textureDimensions(gas).y) / (P.m0.y - P.m0.x); var g: vec4f;       // cells of the finest level in a pixel
  if (lv < 1.5) { g = textureSampleLevel(gas, rep, at, 0.0); } else if (lv < 3.0) { g = textureSampleLevel(gas1, rep, at, 0.0); } else { g = textureSampleLevel(gas2, rep, at, 0.0); }
  if (g.y < 0.05) { return o; } let ih = exp(1.4 - 2.8 * g.x); let p = o.q * ih; if (p >= 5.0) { return o; } let sk = w.b.y;
  let body = exp(select(-1.0 - (p - 1.0) / sk - select(0.0, 0.6 * sq(p - 2.0), p > 2.0), -p * p, p < 1.0) + g.y * 20.0 - 14.0); let base = exp(w.a.z) / over(0.0, sk);
  let tu = min(body * base * over(p, sk), exp(w.a.z)); let e = grey(tu, exp(w.a.z), g.w, w.b.w);
  let haze = select(0.0, P.f2.w * exp(-3.0 * (p - 1.0) - select(0.0, 1.5 * sq(p - 2.0), p > 2.0)) * min((p - 0.8) * 5.0, 1.0) * sq(max(1.0 - sq(p / 4.0), 0.0)), p > 0.8);
  let V = velocity(s.r, s.n.z); let nu = max(V.x + lam * V.z - s.du * s.r * s.r / max(s.r * s.r - 2.0 * s.r + a * a, 1e-12) * V.y, 1e-3);
  o.rate = base / o.H * (body * ih + haze) * nu * (s.r * s.r + a * a * s.n.z * s.n.z); o.c = lut(w.a.x + g.z * 4.0 - 1.6 + e + log(ef / nu)); return o;
}

fn shoot_fast(px: vec2f, id: vec2u) -> vec4f {
  let pix = P.eye.w; let d = normalize(P.bz.xyz + P.bx.xyz * ((px.x - 0.5 * P.by.w) * pix) - P.by.xyz * ((px.y - 0.5 * P.bz.w) * pix)); let a = P.g1.z; let ab = -a;
  let rho = length(P.eye.xyz); let r0 = rho * (1.0 + 1.0 / rho + (1.0 - a * a) / (4.0 * rho * rho)); let ray = kerr_start(P.eye.xyz * (r0 / rho), d, ab); let lam = ray.lam; let eta = ray.eta; let ef = 1.0 / ray.E;
  let uh = 0.985 / (1.0 + sqrt(1.0 - a * a)); let uo = 1.0 / P.g1.y; let kk = eta + sq(lam - ab); let hm = P.g2.y; let foot_ = 0.75 + 0.5 * f32(hash(id.x, id.y, 2u, 9u) & 0xffffu) / 65536.0; let jit = 0.2 + 0.8 * f32(hash(id.x, id.y, 1u, 9u) & 0xffffu) / 65536.0;
  var k0 = ray.k; var k1 = k0; var h = 0.0; var x = 1.0; var seg = 0.0; var f0 = 0.0; var f1 = 0.0; var del = 0.0; var run = 0.0; var I = vec3f(0.0); var Tr = 1.0; var tau = 0.0; var count = 0.0; var steps = 0; var p: See; var have = false; var shrink = 1.0;
  for (var it = 0; it < 420; it++) {
    if (x >= 0.99999) {                                                    // on to the next piece of the path
      if (steps > 0) { del += seg * 0.5 * (f0 + f1); run += seg; k0 = k1; } steps++; if (steps > 90) { break; }
      h = 0.2 / sqrt(1.0 + 0.25 * abs(eta + lam * lam) + 4.5 * kk * k0.u); k1 = kerr_step(k0, ab, lam, eta, h); if (k1.u >= uh || k1.u <= 0.0 || (k1.u < uo && k1.v < 0.0 && k0.u < uo)) { break; }
      seg = chord(k0, 1.0 / k1.u, k1.n); f0 = dt_dtau(1.0 / k0.u, k0.n.z, lam, a) * k0.u * k0.u; f1 = min(dt_dtau(1.0 / k1.u, k1.n.z, lam, a) * k1.u * k1.u, 50.0); x = 0.0;
      if (max(k0.u, k1.u) < uo || (k0.n.z > hm && k1.n.z > hm) || (k0.n.z < -hm && k1.n.z < -hm)) { x = 1.0; have = false; } continue;
    }
    if (!have) { p = look(herm(k0, k1, h, x), pix * run * foot_, del, lam, ef); have = true; }
    let per = 1.0 / (p.r * p.r * h); var len = P.s0.x * p.H; if (p.q > p.tp) { len = max(len, min((p.q - p.tp) * p.H * 0.9, 0.08 * p.r)); }
    if (p.rate > 0.0) { len = min(len, 2.0 * P.s0.y / (p.rate * h * per)); } if (count == 0.0) { len *= jit; }
    let st = min(max(len * shrink, 0.004 * p.H) * per, 1.0 - x); let s = herm(k0, k1, h, x + st); let pl = chord(k0, s.r, s.n); let n = look(s, pix * (run + pl) * foot_, del + pl * (f0 + 0.5 * (f1 - f0) * pl / max(seg, 1e-12)), lam, ef); count += 1.0;
    let A = max(p.rate, 1e-6 * n.rate); let B = max(n.rate, 1e-6 * p.rate); var dt = 0.0; if (B > 0.0 && A > 0.0) { let l = log(B / A); dt = h * st * select((B - A) / l, 0.5 * (A + B), abs(l) < 0.02); }
    // a step that enters the gas is cut back until it starts at the surface: otherwise the light depends on where the leap happened to end, and the cells of the top map show as teeth
    if (tau < 2.0 && shrink > 0.02 && (dt > 1.6 * P.s0.y || (n.rate > 20.0 * p.rate && n.rate * h * st > P.s0.z))) { shrink *= 0.35; continue; }
    shrink = 1.0; x += st;
    if (dt > 1e-6) { let E = exp(-dt); let m = select((1.0 - E) / dt, 1.0 - 0.5 * dt + dt * dt / 6.0, dt < 0.02); I += Tr * (select(p.c, n.c, p.rate <= 0.0) * (m - E) + select(n.c, p.c, n.rate <= 0.0) * (1.0 - m)); Tr *= E; tau += dt; if (spent(Tr, I)) { break; } }
    p = n;
  }
  return vec4f(I, count);
}

@compute @workgroup_size(8, 8)
fn fast(@builtin(global_invocation_id) g: vec3u) {
  let w = u32(P.by.w); let id = vec2u(g.x, g.y + P.size.x) * P.size.yz + vec2u(P.size.w % P.size.y, P.size.w / P.size.y); if (id.x >= w || id.y >= u32(P.bz.w)) { return; }
  img[id.y * w + id.x] = shoot_fast(vec2f(id) + 0.5, id);
}
