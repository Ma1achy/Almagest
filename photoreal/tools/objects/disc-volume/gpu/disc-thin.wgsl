// Appended to disc-march, disc-bake and disc-fast. The live version for a hole without spin.
// Path: light round a mass that does not spin stays in a plane, so its height over the disc is a plain sine of the angle swept round the hole, and the places
// where it can meet gas are known at once. Only the radius (and the delay) is looked up, in a table with one row a path: the idea and the row spacing are those of
// object-speed's object-orbit.wgsl. Nothing is stepped outside the gas.
// Gas: thin discs are as warm as their radius says, so a cell holds one half float, the density itself: read between cells it keeps the mass (its logarithm would lose gas wherever the disc is lumpy). THICK reads the four channels of disc-bake instead, with heat by cell.
override NX: u32 = 512u; override NY: u32 = 512u; override NZ: u32 = 32u; override ROWS: u32 = 32u; override THICK: bool = false; override MIXED: f32 = 0.5; override FINE: f32 = 3.0; override FAR: bool = false;      // FINE: cells of the finest level a pixel may cover before the next is read; FAR: a third level too, whose even gas is 3 to 11% too deep. MIXED: how far pixels differ in the size they ask for, which hides the seam between levels as grain
const COLS = 512u; const HALF = 256u; const CROWD = 12.0;
@group(0) @binding(17) var<storage, read_write> cells: array<u32>;          // one slice of ROWS radii, two cells of azimuth a word; copied to the texture at once, since r16float cannot be written to directly everywhere
@group(0) @binding(19) var<storage, read> T: array<vec4f>;                  // by radius and band, three a radius, see export.py `thin`
@group(0) @binding(20) var orbit_: texture_2d<f32>;                         // b/r, its slope with the swept angle, light delay less the camera's distance
@group(0) @binding(21) var<storage, read> sweep: array<f32>;               // whole angle swept, one a row
@group(0) @binding(22) var orbit_out: texture_storage_2d<rgba16float, write>;
@group(0) @binding(23) var<storage, read_write> sweep_out: array<f32>;
@group(0) @binding(24) var lin: sampler;

// ---- the volume ----
fn dense(lr: f32, ph: f32, q: f32) -> f32 {                                  // density over that of the smooth mid-plane
  let a = abs(q); let w = row(lr); let r = exp(lr); let H = exp(w.a.y); let cell = max(TP / f32(NX), (P.m0.y - P.m0.x) / f32(NY)); let cz = 2.0 * REACH / f32(NZ) * H / r;
  let g = gas_at(lr, q * H, w, fields(lr, ph, q * H / r, 0.0, 0.0, cell, cz)); return g.rho * H * over(0.0, w.b.y) * exp(-w.a.z) * clamp((REACH - a) * 3.0, 0.0, 1.0);
}
fn stride() -> u32 { return max(NX, 128u) / 2u; }                          // words a row: copies need rows of 256 bytes or a multiple
fn put(g: vec3u, o: vec4f) { let i = (g.z * ROWS + g.y) * stride() + 2u * g.x; let v = min(o, vec4f(6e4)); cells[i] = pack2x16float(v.xy); cells[i + 1u] = pack2x16float(v.zw); }
@compute @workgroup_size(2, 4, 4)
fn bake_thin(@builtin(global_invocation_id) g: vec3u) {
  let y = g.y + P.size.x; if (g.x >= NX / 4u || y >= NY || g.y >= ROWS || g.z >= NZ) { return; } let lr = P.m0.x + (P.m0.y - P.m0.x) * (f32(y) + 0.5) / f32(NY); let q = REACH * (2.0 * (f32(g.z) + 0.5) / f32(NZ) - 1.0); var o: vec4f;
  for (var k = 0u; k < 4u; k++) { o[k] = dense(lr, (f32(g.x * 4u + k) + 0.5) / f32(NX) * TP - P.m0.z * (lr - P.m0.x), q); }
  put(g, o);
}
// next coarser level, 2 x 2 in azimuth and radius, never in height: mass is kept. NX, NY: size of the level written
@compute @workgroup_size(4, 4, 4)
fn halve_thin(@builtin(global_invocation_id) g: vec3u) {
  let y = g.y + P.size.x; if (g.x >= NX / 4u || y >= NY || g.y >= ROWS || g.z >= NZ) { return; } var o: vec4f;
  for (var k = 0u; k < 4u; k++) {
    var s = 0.0; for (var j = 0u; j < 4u; j++) { s += textureLoad(from_, vec3u((g.x * 4u + k) * 2u + (j & 1u), y * 2u + (j >> 1u), g.z), 0).x; }
    o[k] = 0.25 * s;
  }
  put(g, o);
}

// ---- the paths ---- one table a camera distance. Rows 0 to HALF-1 fall in, the rest pass by; both crowd towards the path that winds for ever
fn edge(u: f32) -> f32 { return asin(min(5.196152 * u * sqrt(1.0 - 2.0 * u), 1.0)); }
fn pull(y: vec2f) -> vec2f { return vec2f(y.y, y.x * (3.0 * y.x - 1.0)); }
fn next_(y: vec2f, h: f32) -> vec2f { let a = pull(y); let b = pull(y + 0.5 * h * a); let c = pull(y + 0.5 * h * b); return y + h / 6.0 * (a + 2.0 * (b + c) + pull(y + h * c)); }
fn wait_(u: f32, b: f32) -> f32 { return 1.0 / (b * u * u * max(1.0 - 2.0 * u, 1e-3)); }
@compute @workgroup_size(8)
fn orbits(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= 2u * HALF) { return; }
  let falls = id.x < HALF; let k = f32(id.x % HALF) / f32(HALF - 1u); let off = clamp((exp(CROWD * k) - 1.0) / (exp(CROWD) - 1.0), 1e-5, 0.99999); let rho = P.bx.w; let u0 = 1.0 / (rho + 1.0 + 0.25 / rho); let e = edge(u0);
  let turn = select(e + (PI - e) * off, e * (1.0 - off), falls); let b = sin(turn) / (u0 * sqrt(1.0 - 2.0 * u0)); let y0 = vec2f(u0, cos(turn) / b); var y = y0; var all = 0.0;
  for (var i = 0; i < 6000; i++) { let v = next_(y, 0.01); if (v.x <= 0.0) { all += 0.01 * y.x / (y.x - v.x); break; } if (v.x >= 0.495) { all += 0.01 * (0.495 - y.x) / (v.x - y.x); break; } all += 0.01; y = v; }
  sweep_out[id.x] = all; let piece = all / f32(COLS - 1u); let n = i32(max(ceil(piece / 0.01), 1.0)); let h = piece / f32(n); y = y0; var t = -rho;
  for (var c = 0u; c < COLS; c++) {
    textureStore(orbit_out, vec2u(c, id.x), vec4f(b * y, clamp(t, -1e3, 1e3), 1.0));
    for (var i = 0; i < n; i++) { let v = next_(y, h); let m = next_(y, 0.5 * h); if (y.x > 1e-4) { t += h / 6.0 * (wait_(y.x, b) + 4.0 * wait_(max(m.x, 1e-4), b) + wait_(max(v.x, 1e-4), b)); } y = v; }
  }
}

// ---- the march ----
struct Way { e1: vec3f, L: f32, e2: vec3f, lam: f32, row: f32, all: f32, ef: f32, foot: f32 };
struct Here { rate: f32, c: vec3f, q: f32, H: f32, tp: f32, u: f32, up: f32 };
fn here(w: Way, s: f32) -> Here {
  let t = textureSampleLevel(orbit_, lin, vec2f((s / w.all * f32(COLS - 1u) + 0.5) / f32(COLS), w.row), 0.0).xyz; var o: Here; o.u = max(t.x / w.L, 1e-6); o.up = t.y / w.L; let r = 1.0 / o.u; let n = w.e1 * cos(s) + w.e2 * sin(s); let foot = w.foot * (t.z + P.bx.w);
  if (THICK) { let k = look(Pt(r, n, 0.0, o.up * w.L, 0.0), foot, t.z + P.bx.w, w.lam, w.ef); o.rate = k.rate / w.L; o.c = k.c; o.q = k.q; o.H = k.H; o.tp = k.tp; return o; }
  let Rc = r * sqrt(max(1.0 - n.z * n.z, 1e-9)); let lR = log(max(Rc, P.g1.x)); let x = clamp((lR - P.g0.x) / P.g0.y, 0.0, f32(NR) - 1.001); let i = u32(x); let f = x - f32(i); let a = mix(T[3u * i], T[3u * i + 3u], f); o.H = exp(a.y); let q = r * n.z / o.H; o.q = abs(q);
  let v = (lR - P.m0.x) / (P.m0.y - P.m0.x); if (o.q >= REACH || v >= 1.0 || r < P.g1.x) { return o; } let b = mix(T[3u * i + 1u], T[3u * i + 4u], f); let op = mix(T[3u * i + 2u], T[3u * i + 5u], f);
  let at = vec3f((atan2(n.y, n.x) + (t.z - P.x0.z) / (Rc * sqrt(Rc)) + P.m0.z * (lR - P.m0.x)) / TP, v, 0.5 * q / REACH + 0.5); let lv = foot * o.u * f32(NY) / (P.m0.y - P.m0.x); var m: f32;
  if (lv < FINE) { m = textureSampleLevel(gas, rep, at, 0.0).x; } else if (lv < 2.0 * FINE || !FAR) { m = textureSampleLevel(gas1, rep, at, 0.0).x; } else { m = textureSampleLevel(gas2, rep, at, 0.0).x; }
  if (m < 6e-5) { return o; } let D = m * exp(a.z);
  let V = velocity(r, n.z); let nu = max(V.x + w.lam * V.z - o.up * w.L * r / max(r - 2.0, 1e-6) * V.y, 1e-3); let e = grey(D * o.H * over(o.q, b.y), exp(b.x), a.w, b.z);
  o.rate = D * (op.x + op.y * m) * nu * r * r / w.L; o.c = lut(a.x + e + log(w.ef / nu)); return o;
}

fn shoot_thin(px: vec2f, id: vec2u) -> vec4f {
  let pix = P.eye.w; let d = normalize(P.bz.xyz + P.bx.xyz * ((px.x - 0.5 * P.by.w) * pix) - P.by.xyz * ((px.y - 0.5 * P.bz.w) * pix)); let rho = P.bx.w; let ray = kerr_start(P.eye.xyz * ((rho + 1.0 + 0.25 / rho) / rho), d, 0.0);
  let L = sqrt(max(ray.eta + ray.lam * ray.lam, 1e-8)); let u0 = ray.k.u; let turn = atan2(L * u0 * sqrt(1.0 - 2.0 * u0), ray.k.v); let e = edge(u0); let falls = turn < e; let off = select((turn - e) / (PI - e), 1.0 - turn / e, falls);
  let k_ = clamp(log(1.0 + off * (exp(CROWD) - 1.0)) / CROWD, 0.0, 1.0) * f32(HALF - 1u); let i = min(u32(k_), HALF - 2u); let base = select(HALF, 0u, falls);
  var w: Way; w.e1 = ray.k.n; w.e2 = ray.k.m / L; w.L = L; w.lam = ray.lam; w.ef = 1.0 / ray.E; w.all = mix(sweep[base + i], sweep[base + i + 1u], k_ - f32(i)); w.row = (f32(base) + k_ + 0.5) / f32(2u * HALF); w.foot = pix * (1.0 - 0.5 * MIXED + MIXED * f32(hash(id.x, id.y, 2u, 9u) & 0xffffu) / 65536.0);
  let A = length(vec2f(w.e1.z, w.e2.z)); let del = atan2(w.e1.z, w.e2.z); let lid = select(P.g2.y * REACH / LID, P.g2.y, THICK); let wide = select(asin(min(lid / max(A, 1e-6), 1.0)), 0.5 * PI, A <= lid); let uo = 1.0 / P.g1.y;
  let jit = f32(hash(id.x, id.y, 1u, 9u) & 0xffffu) / 65536.0; var k = ceil((del - wide) / PI); var s = 0.0; var end = -1.0; var p: Here; var I = vec3f(0.0); var Tr = 1.0; var tau = 0.0; var count = 0.0; var shrink = 1.0; var first = true;
  for (var it = 0; it < 300; it++) {
    if (s >= end) { let c = k * PI - del; s = max(c - wide, 0.0); end = min(c + wide, w.all * 0.9999); k += 1.0; if (s >= w.all * 0.9999) { break; } if (end <= s) { end = -1.0; continue; } p = here(w, s); count += 1.0; first = true; continue; }   // the next layer of gas
    if (p.u < uo) { if (p.up <= 0.0) { break; } s += max((uo - p.u) / p.up, 1e-3); if (s < end) { p = here(w, s); count += 1.0; } continue; }                 // still outside the rim: the tangent never overshoots
    let c = abs(A * cos(s + del)); var len = P.s0.x * p.H * p.u / max(c, 0.02); if (THICK && p.q > p.tp) { len = max(len, (p.q - p.tp) * 0.9 * p.H * p.u / max(c, 0.05)); } len = min(len, P.x0.x / sqrt(1.0 + sq(p.up / p.u)));
    if (p.rate > 0.0) { len = min(len, 2.0 * P.s0.y / p.rate); } if (first) { len *= 0.1 + 0.9 * jit; }
    let to = min(s + max(len * shrink, 1e-5), end); let n = here(w, to); count += 1.0; var dt = 0.5 * (p.rate + n.rate) * (to - s);
    if (THICK && p.rate + n.rate > 0.0) { let a = max(p.rate, 1e-6 * n.rate); let b = max(n.rate, 1e-6 * p.rate); let l = log(b / a); if (abs(l) > 0.02) { dt = (b - a) / l * (to - s); } }
    if (tau < 2.0 && shrink > 0.02 && (dt > 2.0 * P.s0.y || (THICK && n.rate > 20.0 * p.rate && n.rate * (to - s) > P.s0.z))) { shrink *= 0.35; continue; }
    shrink = 1.0; first = false; s = to; if (dt > 1e-6) { let E = exp(-dt); let m = select((1.0 - E) / dt, 1.0 - 0.5 * dt + dt * dt / 6.0, dt < 0.02); I += Tr * (select(p.c, n.c, p.rate <= 0.0) * (m - E) + select(n.c, p.c, n.rate <= 0.0) * (1.0 - m)); Tr *= E; tau += dt; if (spent(Tr, I)) { break; } }
    p = n;
  }
  return vec4f(I, select(Tr, count, P.m1.w > 0.0));                          // light, and the share of sky seen (or the samples taken)
}
@compute @workgroup_size(8, 8)
fn thin(@builtin(global_invocation_id) g: vec3u) {
  let w = u32(P.by.w); let id = g.xy * P.size.yz + vec2u(P.size.w % P.size.y, P.size.w / P.size.y); if (id.x >= w || id.y >= u32(P.bz.w)) { return; }
  img[id.y * w + id.x] = shoot_thin(vec2f(id) + 0.5, id);
}
