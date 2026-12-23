// Builds one shell's map (remnants, wind bubbles, pulsar nebulae): a front carried outward through the gas the
// march draws, then what each direction shines. CPU study: tools/remnants/remnant.cpp. Laws: physics/nebular/remnant.ts.
// The map holds ln radius, then red low ions, H-alpha and [O III] per direction, each with a mean of exactly 1: the totals
// come from the law. The lines of a cooling shock are RB_LINES, written in front of this file from shock-lines.json.
struct RbJob {
  centre: vec3f, pc: f32,          // local units; pc per local unit
  axis: vec3f, stretch: f32,
  field: vec3f, along: f32,
  phase: vec3f, slope: f32,
  radius: f32, soft: f32, cover: f32, speed: f32,   // cover: for a cooled remnant, nitrogen over the sun's
  kind: u32, n: u32, sys: u32, step: u32,
  level: u32, row_words: u32, steps: u32,
  m: u32,                          // the front's own grid, coarser than the map
  around: array<vec4f, 9>,         // what the blast runs into and how it went off (physics/nebular/surroundings.ts)
}
@group(0) @binding(0) var<uniform> job: RbJob;
@group(0) @binding(1) var<storage, read_write> work: array<f32>;
@group(0) @binding(2) var<storage, read_write> cells: array<vec2u>;
// Table row 0 of the shell; then what the passes hand on.
@group(0) @binding(3) var<storage, read_write> state: array<vec4f, 3>;

const RB_OLD: u32 = 0u;
const RB_BALMER: u32 = 1u;
const RB_EJECTA: u32 = 2u;
const RB_THREADS: u32 = 3u;
const RB_WIND: u32 = 4u;
const RB_SKIN: u32 = 5u;
const RB_BOW: u32 = 6u;
const RB_STEEP: f32 = 0.9;         // greatest |d ln radius / d angle| of a front, about 42 degrees [A]
const RB_FORGET: f32 = 4.0;        // about the slope of the cooling column with speed
const RB_DEPTH: f32 = 0.06;        // a front answers new gas over this share of its radius

fn rb_oct(u: vec2f) -> vec3f {
  let f = 2.0 * u - 1.0;
  let z = 1.0 - abs(f.x) - abs(f.y);
  let s = select(vec2f(-1.0), vec2f(1.0), f >= vec2f(0.0));
  return vec3f(select((1.0 - abs(f.yx)) * s, f, z >= 0.0), z);
}
fn rb_dir(i: vec2u, n: u32) -> vec3f { return normalize(rb_oct((vec2f(i) + 0.5) / f32(n))); }
// Solid angle of a texel, mean pi over the square.
fn rb_solid(i: vec2u, n: u32) -> f32 {
  let q = rb_oct((vec2f(i) + 0.5) / f32(n));
  return pow(dot(q, q), -1.5);
}
// Solid angle a bilinear read gives to a texel: its tent over the neighbours, mirrored at the map's edge.
fn rb_tent(i: vec2u, n: u32) -> f32 {
  var s = 0.0;
  for (var k = 0u; k < 64u; k++) {
    let o = (vec2f(f32(k & 7u), f32(k >> 3u)) - 3.5) / 4.0;
    let w = 1.0 - abs(o);
    let u = abs((vec2f(i) + 0.5 + o) / f32(n));
    let q = rb_oct(1.0 - abs(1.0 - u));
    s += w.x * w.y * pow(dot(q, q), -1.5);
  }
  return s / 16.0;
}
fn rb_wrap(p: vec2i, n: i32) -> vec2u {
  var q = p;
  if (q.x < 0) { q = vec2i(-1 - q.x, n - 1 - q.y); } else if (q.x >= n) { q = vec2i(2 * n - 1 - q.x, n - 1 - q.y); }
  if (q.y < 0) { q = vec2i(n - 1 - q.x, -1 - q.y); } else if (q.y >= n) { q = vec2i(n - 1 - q.x, 2 * n - 1 - q.y); }
  return vec2u(q);
}
// Planes of the work buffer, each m x m floats: radius, next radius, step, ln gas met, speed, column; then row sums, levels.
fn rb_plane(k: u32) -> u32 { return k * job.m * job.m; }
fn rb_rows() -> u32 { return rb_plane(6u); }
fn rb_levels(l: u32) -> u32 {
  var o = rb_rows() + 8u * job.n;
  for (var i = 0u; i < l; i++) { o += 4u * (job.n >> i) * (job.n >> i); }
  return o;
}
fn rb_at(k: u32, p: vec2i) -> f32 { let q = rb_wrap(p, i32(job.m)); return work[rb_plane(k) + q.x + job.m * q.y]; }
fn rb_uv(d: vec3f) -> vec2f {
  let q = d.xy / (abs(d.x) + abs(d.y) + abs(d.z));
  let s = select(vec2f(-1.0), vec2f(1.0), q >= vec2f(0.0));
  return 0.5 * select((1.0 - abs(q.yx)) * s, q, d.z >= 0.0) + 0.5;
}
// Cubic B-spline of the front's planes (radius, ln gas, speed, column): no creases or steps at its coarse texels.
fn rb_front(d: vec3f) -> vec4f {
  let x = rb_uv(d) * f32(job.m) - 0.5;
  let i = vec2i(floor(x));
  let f = x - floor(x);
  let g = 1.0 - f;
  let w = array<vec2f, 4>(g * g * g / 6.0, (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0, (4.0 - 6.0 * g * g + 3.0 * g * g * g) / 6.0, f * f * f / 6.0);
  var o = vec4f(0.0);
  for (var k = 0; k < 16; k++) {
    let a = k & 3;
    let b = k >> 2u;
    let p = i + vec2i(a, b) - 1;
    o += w[a].x * w[b].y * vec4f(rb_at(0u, p), rb_at(3u, p), rb_at(4u, p), rb_at(5u, p));
  }
  return o;
}

fn rb_ln_gas(d: vec3f, r: f32, width: f32) -> f32 {
  let pl = job.centre + d * (r / job.pc);
  let fpl = width / job.pc;
  let gh = vt_gas_direct_with_heights(job.sys, pl, fpl);
  let g = gh.gd;
  let h = gh.hs.h;
  let disc = g.a.y * vt_sech2(g.d, h.y) + g.a.z * vt_sech2(g.d, h.z) + g.a.w * vt_expp(g.d, h.w);
  // Without the galaxy's gas maps (one shell drawn alone): the same layer, from its height and scale height.
  let z = job.around[8].x + d.z * r;
  let ln_disc = select(log(max(disc, 1e-20)), -2.0 * log(cosh(clamp(z / max(job.around[8].y, 1.0), -20.0, 20.0))), disc <= 0.0);
  return job.soft * log((vt_dust_field(vt_sys_row, pl, fpl) + 0.02)) + max(ln_disc, -20.0);
}
// ln density of the surroundings over the plain gas at p (pc from the explosion). CPU twin: surroundings.ts lnAround.
fn rb_around(p: vec3f) -> f32 {
  let e = job.around;
  var l = clamp(dot(e[0].xyz, p) * e[0].w, -3.0, 3.0);
  if (e[1].w > 0.0) { l += e[2].x * (1.0 - smoothstep(0.75, 1.2, distance(p, e[1].xyz) / e[1].w)); }
  if (e[3].w > 0.0) {
    let q = p - e[3].xyz;
    let r = max(length(q), 1e-6);
    let c = dot(q, e[4].xyz) / r;
    let x = r / (e[3].w * mix(1.0, e[4].w, c * c));
    let y = (x - 1.0 - 0.5 * e[2].w) / e[2].w;
    l = l * smoothstep(0.7, 1.0, x) + e[2].y * (1.0 - smoothstep(0.88, 1.0, x)) + e[2].z * exp(-y * y);
  }
  if (e[5].w > 0.0) {
    let x = distance(p, e[5].xyz) / e[5].w;
    let y = (x - 1.06) / 0.08;
    l += -3.0 * (1.0 - smoothstep(0.88, 1.0, x)) + 1.6 * exp(-y * y);
  }
  return l;
}
// ln of the energy sent into a direction over the mean: a lopsided blast, and a pair of jets.
fn rb_blast(d: vec3f) -> f32 {
  return dot(job.around[6].xyz, d) + job.around[6].w * exp((abs(dot(job.around[7].xyz, d)) - 1.0) / 0.05);
}
fn rb_steps_r(s: f32) -> f32 { return job.radius * pow(4.0, s / f32(job.steps) - 1.0); }

var<workgroup> rb_acc: array<f32, 256>;
@compute @workgroup_size(256)
fn rb_mean(@builtin(local_invocation_index) li: u32) {
  vt_load(job.sys);
  let z = 1.0 - (2.0 * f32(li) + 1.0) / 256.0;
  let a = 2.39996323 * f32(li);
  let d = vec3f(sqrt(1.0 - z * z) * vec2f(cos(a), sin(a)), z);
  rb_acc[li] = rb_ln_gas(d, job.radius * pow(fract(f32(li) * 0.7548777 + 0.5), 1.0 / 3.0), 0.02 * job.radius) / 256.0;
  workgroupBarrier();
  for (var s = 128u; s > 0u; s >>= 1u) {
    if (li < s) { rb_acc[li] += rb_acc[li + s]; }
    workgroupBarrier();
  }
  if (li == 0u) { state[1] = vec4f(rb_acc[0], 0.0, 1.0, 0.0); }
}
@compute @workgroup_size(8, 8)
fn rb_init(@builtin(global_invocation_id) id: vec3u) {
  let t = id.x + job.m * id.y;
  let r = rb_steps_r(0.0);
  work[t] = r;
  work[rb_plane(3u) + t] = 0.0;
  work[rb_plane(4u) + t] = 1.0;
  work[rb_plane(5u) + t] = r / 3.0;
}
// Pressure is even inside, so each direction moves at n^-1/2, once its shock has settled into the gas. The pace (pc for a
// front in the plain gas) comes from the same law on a few directions on the CPU, so the mean keeps to its schedule.
@compute @workgroup_size(8, 8)
fn rb_push(@builtin(global_invocation_id) id: vec3u) {
  vt_load(job.sys);
  let t = id.x + job.m * id.y;
  let r = work[t];
  let d = rb_dir(id.xy, job.m);
  let al = dot(d, job.axis);
  let pace = job.around[8].w;
  let gas = clamp(rb_ln_gas(d, r, 3.5449077 / f32(job.m) * r) - state[1].x, -4.0, 4.0);
  let g = clamp(gas + rb_around(d * r), -5.0, 7.0);
  let eq = clamp(exp(0.5 * (rb_blast(d) - g)) * (1.0 + job.stretch * (1.5 * al * al - 0.5)), 0.04, 6.0);
  let k = select(1.0, 1.0 - exp(-pace * work[rb_plane(4u) + t] / (RB_DEPTH * r)), job.step > 0u);
  let n = rb_plane(3u) + t;
  let v = rb_plane(4u) + t;
  let c = rb_plane(5u) + t;
  work[n] = mix(work[n], g, k);
  let before = work[v];
  work[v] = mix(before, eq, k);
  // Gas swept while the front was faster is too hot to cool now: what counts is the column since it slowed.
  work[c] *= pow(min(1.0, work[v] / before), RB_FORGET);
  let dr = work[v] * pace;
  work[rb_plane(2u) + t] = dr;
  // Gas swept up per area, thinned as the front spreads.
  work[c] = select(work[c] * r * r / ((r + dr) * (r + dr)), r / 3.0 * exp(g), job.step == 0u) + dr * exp(g);
}
// Each point sends out its own wavelet (Hopf and Lax's solution): bulges grow round, dents turn into creases.
// Five texels each way hold the fastest wavelet of a step; a narrower search cuts bulges off along the map's rows.
@compute @workgroup_size(8, 8)
fn rb_grow(@builtin(global_invocation_id) id: vec3u) {
  let d = rb_dir(id.xy, job.m);
  var best = 0.0;
  for (var k = 0; k < 121; k++) {
    let q = rb_wrap(vec2i(id.xy) + vec2i(k % 11, k / 11) - 5, i32(job.m));
    let t = q.x + job.m * q.y;
    let r = work[t];
    let g = work[rb_plane(2u) + t];
    let e = rb_dir(q, job.m) - d;
    // The hot inside also closes round an obstacle from its sides, so the front never leans over further than RB_STEEP.
    best = max(best, max(r + g - r * r * dot(e, e) / (2.0 * g), r * exp(-RB_STEEP * length(e))));
  }
  work[rb_plane(1u) + id.x + job.m * id.y] = best;
}
@compute @workgroup_size(8, 8)
fn rb_ease(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy);
  let g = vec2f(rb_at(1u, p + vec2i(1, 0)) - rb_at(1u, p - vec2i(1, 0)), rb_at(1u, p + vec2i(0, 1)) - rb_at(1u, p - vec2i(0, 1)));
  // Where the front leans steeply over, its wavelets start too far apart to join and would leave a scallop at every texel.
  let side = mix(0.06, 0.30, smoothstep(0.35, 0.9, length(g) / (2.0 * 3.5449077 / f32(job.m) * rb_at(1u, p))));
  var s = 0.0;
  for (var k = 0; k < 9; k++) {
    let o = vec2i(k % 3, k / 3) - 1;
    s += rb_at(1u, p + o) * select(side, 1.0 - 2.0 * side, o.x == 0) * select(side, 1.0 - 2.0 * side, o.y == 0);
  }
  work[id.x + job.m * id.y] = s;
}

fn rb_noise(p: vec3f) -> f32 { return gamer_noise(p) / 0.27; }
fn rb_fbm(p0: vec3f, oct: u32, gain: f32) -> f32 {
  var p = p0;
  var s = 0.0;
  var a = 1.0;
  var t = 0.0;
  for (var o = 0u; o < oct; o++) {
    s += a * rb_noise(p + f32(o) * vec3f(7.1, 3.7, 1.3));
    t += a * a;
    a *= gain;
    p *= 2.03;
  }
  return s / sqrt(t);
}
// Wrinkles of measured slope at every scale the map can hold: round bulges, sharp creases, drawn out along the field.
// y: gas slid into the creases, as in thin cooled shells (mean about 1).
// e: the place on the front in mean radii; the displacement comes back over the local radius.
fn rb_wrinkle(e: vec3f, top: f32) -> vec2f {
  let p = e + job.field * (dot(e, job.field) * (job.along - 1.0));
  let far = length(e);
  let least = 5.0 * 3.5449077 / f32(job.n) * max(far, 0.3);
  var s = 0.0;
  var c = 0.0;
  var cw = 0.0;
  var a = 1.0;
  var lam = top;
  for (var o = 0u; o < 7u && lam > least; o++) {
    let n = rb_noise(p / lam + job.phase + f32(o) * vec3f(5.3, 2.9, -1.7));
    s += job.slope * lam * (0.75 * n + 0.45 * (abs(n) - 0.8));
    if (o < 6u) {
      let w = 0.12 + 0.03 * f32(o);
      c += a * exp(-0.5 * n * n / (w * w)) / w;
      cw += a;
      a *= 0.8;
    }
    lam *= 0.52;
  }
  return vec2f(s / max(far, 0.3), c / max(cw, 1e-6));
}
fn rb_hash(p: vec3i) -> u32 {
  var h = bitcast<u32>(p.x) * 0x8da6b343u + bitcast<u32>(p.y) * 0xd8163841u + bitcast<u32>(p.z) * 0xcb1ab31fu;
  h = (h ^ (h >> 16u)) * 0x7feb352du;
  h = (h ^ (h >> 15u)) * 0x846ca68bu;
  return h ^ (h >> 16u);
}
// Distance to the nearest cell edge, and that edge's own random brightness.
fn rb_cells(p: vec3f) -> vec2f {
  let c = floor(p);
  var f = vec2f(1e9);
  var h = vec2u(0u);
  for (var k = 0; k < 27; k++) {
    let o = vec3i(k % 3, (k / 3) % 3, k / 9) - 1;
    let g = rb_hash(vec3i(c) + o);
    let e = c + vec3f(o) + vec3f(f32(g & 1023u), f32((g >> 10u) & 1023u), f32((g >> 20u) & 1023u)) / 1023.0 - p;
    let q = dot(e, e);
    if (q < f.x) { f = vec2f(q, f.x); h = vec2u(g, h.x); } else if (q < f.y) { f.y = q; h.y = g; }
  }
  return vec2f(sqrt(f.y) - sqrt(f.x), f32(((h.x ^ h.y) * 0x9E3779B1u) >> 12u) / 1048575.0);
}
fn rb_warp(q: vec3f, gain: f32) -> vec3f {
  return vec3f(rb_fbm(q, 5u, gain), rb_fbm(q + vec3f(9.0, 2.0, 4.0), 5u, gain), rb_fbm(q + vec3f(1.0, 8.0, 5.0), 5u, gain));
}
// Where the hydrogen ahead of a fast shock is still neutral: the denser gas (front's own gas, and broad patches).
fn rb_neutral(d: vec3f, gas: f32) -> f32 {
  return 0.35 * rb_fbm(1.5 * d + job.phase, 3u, 0.5) + 0.8 * gas + 0.6 * dot(d, job.field);
}
// Lines of a cooling shock over the H-beta of a complete one: H-alpha, [O III] 5007, both red [N II], [S II] with [O I].
// v7: speed in 100 km/s; x: log10 of the swept column over what cooling takes. RB_LINES: physics/nebular/shock.ts.
fn rb_lines(v7: f32, x: f32) -> vec4f {
  var i = 0u;
  var j = 0u;
  let v = clamp(100.0 * v7, RB_SPEED[0], RB_SPEED[RB_SPEEDS - 1u]);
  let d = clamp(pow(10.0, x), RB_DONE[0], RB_DONE[RB_DONES - 1u]);
  for (var k = 1u; k < RB_SPEEDS - 1u; k++) { if (v >= RB_SPEED[k]) { i = k; } }
  for (var k = 1u; k < RB_DONES - 1u; k++) { if (d >= RB_DONE[k]) { j = k; } }
  let a = (v - RB_SPEED[i]) / (RB_SPEED[i + 1u] - RB_SPEED[i]);
  let b = (d - RB_DONE[j]) / (RB_DONE[j + 1u] - RB_DONE[j]);
  let o = i * RB_DONES + j;
  return mix(mix(RB_LINES[o], RB_LINES[o + 1u], b), mix(RB_LINES[o + RB_DONES], RB_LINES[o + RB_DONES + 1u], b), a) * smoothstep(-0.6, -0.3, x);
}
// Folds of a cooled sheet lie along one another: long strands that run together and part, not a net. Zero lines of noise
// drawn out nine to seventeen times along a bent axis. x: strand brightness (mean about 1), y: displacement over lam,
// z: share of the sheet here that is folded into strands at all.
fn rb_ribbon(d: vec3f, lam: f32) -> vec3f {   // d: place on the front in mean radii
  let ph = job.phase.yzx;
  let texel = 3.5449077 / f32(job.n);
  let bend = vec3f(rb_noise(1.1 * d + ph), rb_noise(1.1 * d + ph.yzx + 9.0), rb_noise(1.1 * d + ph.zxy + 5.0));
  let axis = normalize(job.field + 0.6 * job.axis + 0.45 * bend);
  let slope = dot(normalize(d), axis);
  // Where the axis points out of the sheet there is nothing to lie along.
  let flat = 1.0 - smoothstep(0.55, 0.9, abs(slope));
  let warp = 0.16 * bend + 0.035 * vec3f(rb_noise(4.3 * d + ph), rb_noise(4.3 * d + ph + 7.0), rb_noise(4.3 * d + ph + 13.0));
  var light = 0.0;
  var push = 0.0;
  var w = 1.0;
  var ws = 0.0;
  for (var k = 0u; k < 4u; k++) {
    let fk = f32(k);
    // Each family's axis leans a little against the last: strands braid where two cross at a small angle.
    let ax = normalize(axis + 0.16 * vec3f(sin(2.1 * fk), cos(3.7 * fk), sin(1.3 * fk + 1.0)));
    let q = d + warp * (1.0 - 0.12 * fk);
    let l = lam * pow(0.6, fk);
    let n = rb_noise((q - ax * dot(q, ax) * (0.94 - 0.02 * fk)) / l + ph + fk * vec3f(31.0, 7.0, 5.0));
    // A strand is bright for a while along its way, then lost.
    let bright = exp(1.9 * rb_fbm(2.4 * d + ph.zyx + fk * vec3f(3.0, 1.0, 6.0), 2u, 0.6) - 1.3);
    let wd = max(0.07 + 0.03 * fk, 1.2 * texel * length(d) / l);
    let a = abs(n);
    light += w * bright * (exp(-0.5 * a * a / (wd * wd)) + 0.25 * exp(-a / (4.0 * wd))) / wd * 0.36;
    push += w * n * pow(0.6, fk);
    ws += w;
    w *= 0.8;
  }
  return vec3f(light / ws, push / ws, flat * smoothstep(-0.45, 0.85, rb_fbm(1.35 * d + ph.zyx, 4u, 0.55)));
}
struct RbShine { r: f32, ha: f32, o3: f32, low: f32 }
// Cosine between the front's normal and its radius: a wall leaning over is hit by a slower shock.
fn rb_lean(d: vec3f, R: f32) -> f32 {
  let u = normalize(cross(d, select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(d.x) < 0.7)));
  let v = cross(d, u);
  let e = 4.0 * 3.5449077 / f32(job.m);
  let g = vec2f(rb_front(normalize(d + e * u)).x - rb_front(normalize(d - e * u)).x, rb_front(normalize(d + e * v)).x - rb_front(normalize(d - e * v)).x) / (2.0 * e * R);
  return 1.0 / sqrt(1.0 + dot(g, g));
}
// The front without the scallops its wavelets leave from texel to texel: read with four neighbours a texel off.
fn rb_calm_front(d: vec3f) -> vec4f {
  let u = normalize(cross(d, select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(d.x) < 0.7)));
  let v = cross(d, u);
  let e = 1.1 * 3.5449077 / f32(job.m);
  return 0.32 * rb_front(d) + 0.17 * (rb_front(normalize(d + e * u)) + rb_front(normalize(d - e * u)) + rb_front(normalize(d + e * v)) + rb_front(normalize(d - e * v)));
}
fn rb_shine(d: vec3f) -> RbShine {
  let F = rb_calm_front(d);
  let R = F.x;
  let ph = job.phase;
  let gas = F.y;
  let vel = F.z;
  // Where this piece of front is, in mean radii: folds and clumps have sizes in space, not in angle, so a wall that runs
  // far out or close in is not drawn into rays.
  let e = d * clamp(R / job.radius, 0.15, 3.0);
  if (job.kind == RB_OLD) {
    // Ripples: gas behind a cooled shock is squeezed until its field holds it, sqrt(2) v / v_A times; the layer is R / 3
    // over that, and folds with waves of about eight layers. Fast or dense: fine ripples. Slow or thin: broad ones.
    let squeeze = max(0.257 * job.speed * sqrt(max(job.around[8].z, 0.01)), 4.0);
    let lam = clamp(2.6 / squeeze, 0.05, 0.32);
    let rib = rb_ribbon(e, lam);
    let w = rb_wrinkle(e, 0.45);
    let st = e + job.field * (dot(e, job.field) * (job.along - 1.0));
    // Each direction has its own speed (v7, 100 km/s), density and column, and shines once that column can cool:
    // N_cool ~ v^4.2, set by when a shell forms in even gas. Laws: remnant.ts sectorLight.
    let lean = rb_lean(d, R);
    // A front held at RB_STEEP is the hot inside closing round an obstacle, not a shock running into gas: it hardly shines.
    let wall = 0.03 + 0.97 * smoothstep(0.735, 0.80, lean);
    let v7 = 0.01 * job.speed * vel * lean;
    let clump = rb_fbm(4.0 * st + 0.35 * rb_warp(1.7 * st + ph, 0.5) + ph, 6u, 0.76);
    let n = job.around[8].z * exp(min(gas, 6.0));
    let x0 = 0.4343 * log(max(F.w * job.around[8].z, 1e-6)) + 0.39 - 1.824 * log(max(v7, 0.05));
    // One column decides every line; what differs is where along the cooling each stands. Fine clumps change it too.
    let x = x0 + 0.22 * rb_fbm(1.6 * st + ph, 3u, 0.5) + 0.34 * clump;
    // Ram pressure of the gas met drives the light (area over the lean); the same pressure slows the shock in a clump.
    let k = rb_lines(v7 * exp(-0.12 * clump), x) * vec4f(1.0, 1.0, job.cover, 1.0);
    let hb = 7.44 * pow(v7, 2.41) * n * exp(0.60 * clump - 0.18) * R * R / lean * smoothstep(0.5, 0.75, v7) * wall;
    // Folded places show ribbons, others an even faint sheet.
    let sheet = mix(0.35, 1.4, rib.z);
    let fold = 0.9 * rib.z;
    let tail = hb * sheet * mix(1.0, rib.x, fold);
    let front = hb * sheet * mix(1.0, 0.35 + 0.65 * rib.x, 0.8 * fold);
    // Too fast to cool: hydrogen alone, faint, all round where the gas ahead is partly neutral.
    let fast = 0.14 * v7 * n * R * R * smoothstep(1.5, 2.5, v7) * smoothstep(-0.8, 0.8, rb_neutral(d, gas)) * wall;
    let calm = mix(0.35, 1.15, rib.z);
    return RbShine(R * (1.0 + w.x * calm + 0.055 * lam * rib.y * rib.z), tail * k.x + fast, front * k.y + 1e-4 * hb, tail * (k.z + k.w));
  }
  if (job.kind == RB_BALMER) {
    let w = rb_wrinkle(e, 0.35);
    let neutral = exp(3.2 * min(rb_neutral(d, gas) - state[2].x, 0.9)) * (0.88 + 0.12 * w.y) * exp(0.25 * rb_fbm(5.0 * e + ph, 4u, 0.5)) + 0.01;
    return RbShine(R * (1.0 + w.x), neutral * vel * R * R, 0.0, 0.0);
  }
  if (job.kind == RB_BOW) {
    // Wind against the gas a star runs through (Wilkin's thin shell), leaning with the gas's own slope and opened wider or
    // closer by the star's speed. cover 1: the dense inner layer, smooth at the nose, breaking up as it flows back.
    // cover 0: the smooth outer shock ahead of it.
    let tilt = normalize(job.axis + 0.30 * job.field);
    let ct = dot(d, tilt);
    let th = clamp(acos(clamp(ct, -1.0, 1.0)), 0.02, 2.75);
    let open = 0.8 + 0.5 * fract(ph.x);
    let lean = 1.0 + 0.28 * sin(th) * sin(th) * rb_noise(0.9 * d + ph);
    let r = pow(sqrt(max(3.0 * (1.0 - th / tan(th)), 0.0)) / sin(th), open) * lean;
    let fall = (0.2 + 0.8 * smoothstep(-0.7, 0.9, ct)) * r * r * exp(-0.09 * r * r) * exp(0.9 * job.around[0].w * job.radius * dot(d, job.around[0].xyz));
    if (job.cover < 0.5) {
      let l = fall * exp(0.35 * rb_fbm(1.6 * d + ph, 3u, 0.5));
      return RbShine(min(r, 7.5) * (1.0 + 0.012 * rb_noise(3.0 * d + ph)), l, l * (0.3 + 0.7 * smoothstep(-0.2, 0.9, ct)), 0.25 * l);
    }
    // Structure moves back with the flow: patterned in space, drawn out along the axis, stronger the farther back.
    let grown = smoothstep(0.3, 1.7, th);
    let at = min(r, 7.5) * d;
    let back = dot(at, tilt);
    let q = (at - tilt * back) + tilt * (0.38 * back);
    let bend = 0.22 * rb_warp(0.8 * q + ph, 0.5);
    let knots = rb_fbm(1.5 * (q + bend) + ph.zxy, 6u, 0.62);
    // Thin layers lie one behind another at the nose.
    let arcs = rb_noise((at - tilt * back) * 0.8 + tilt * (4.5 * back) + 3.0 * bend + ph.yzx);
    let l = fall * exp((0.30 + 0.65 * grown) * knots + 0.8 * arcs * (1.0 - 0.6 * grown));
    let low = l * exp(0.7 * knots);
    return RbShine(min(r, 7.5) * (1.0 + (0.010 + 0.022 * grown) * knots), l, l * (0.15 + 0.85 * smoothstep(0.1, 0.9, ct)) * exp(-0.5 * knots), low);
  }
  if (job.kind == RB_EJECTA) {
    // Ejecta lit by the reverse shock: walls of cavities 0.3-0.6 of the radius, broken into knots and crooked strands.
    let q = 1.9 * d + ph;
    let c = rb_cells(q + 0.11 * rb_warp(1.3 * q, 0.6));
    let wd = 0.05 + 0.07 * c.y;
    let wall = exp(-0.5 * c.x * c.x / (wd * wd));
    let body = rb_fbm(6.0 * d + ph.yzx, 4u, 0.7);
    let big = rb_fbm(1.1 * d + ph.zxy, 4u, 0.5) + 0.8 * rb_blast(d);
    let z = rb_cells(17.0 * d + ph + 0.5 * vec3f(rb_fbm(13.0 * d, 3u, 0.5), rb_fbm(13.0 * d + vec3f(4.0), 3u, 0.5), rb_fbm(13.0 * d + vec3f(8.0), 3u, 0.5)));
    let grain = exp(-0.5 * z.x * z.x / 0.0081) * pow(z.y, 1.5) + 0.5 * smoothstep(1.0, 2.4, rb_fbm(40.0 * d + ph, 2u, 0.8)) + 0.02;
    let l = (wall * (0.15 + 1.2 * c.y) + 0.03) * smoothstep(-0.2, 0.7, big + 0.5 * body) * exp(body) * grain;
    let s = smoothstep(-0.7, 0.7, rb_fbm(2.6 * d + ph.zyx, 5u, 0.65));
    let r = job.radius * (1.0 + 0.09 * rb_fbm(1.2 * d + ph, 2u, 0.5) + 0.035 * rb_fbm(3.0 * d + ph.yxz, 2u, 0.5) - 0.10 * min(c.x, 0.5)) * exp(0.4 * rb_blast(d));
    return RbShine(r, 0.0, l * (1.0 - 0.88 * s), l * s);
  }
  if (job.kind == RB_THREADS) {
    let al = dot(d, job.axis);
    let e1 = 1.0 + job.stretch;
    let oval = (1.0 - 0.3 * job.stretch) / sqrt(al * al / (e1 * e1) + 1.0 - al * al);
    let texel = 3.5449077 / f32(job.n);
    var l = 0.0;
    var hang = 0.0;
    for (var m = 0u; m < 7u; m++) {
      let sd = ph + f32(m) * vec3f(23.0, 5.0, 1.0);
      let sc = job.around[7].w * select(select(5.6, 3.0, m < 6u), 1.55, m < 3u);
      // Edges of warped cells: they branch, and never close into small rings.
      let q0 = sc * d + sd;
      let q = q0 + 0.20 * vec3f(rb_fbm(0.9 * q0, 4u, 0.5), rb_fbm(0.9 * q0 + vec3f(9.0, 2.0, 4.0), 4u, 0.5), rb_fbm(0.9 * q0 + vec3f(1.0, 8.0, 5.0), 4u, 0.5));
      let e = 0.5 * rb_cells(q).x / sc;
      let kn = rb_fbm(8.0 * d + sd, 4u, 0.7);
      let b = exp(1.5 * min(rb_fbm(0.8 * sc * d + sd, 3u, 0.45), 1.5) - 1.2) * select(0.4, 1.0, m < 3u);
      let w0 = select(0.0055, 0.0085, m < 3u) * pow(b, 0.35) * exp(0.3 * kn);
      let w = max(w0, 0.6 * texel);
      l += b * exp(0.4 * kn) * w0 / w * (exp(-0.5 * e * e / (w * w)) + 0.10 * exp(-e / (2.5 * w)));
      hang = max(hang, exp(-e / 0.10) * min(b, 1.0));
    }
    // Threads hang inward from the skin, deepest where they are heaviest.
    let r = job.radius * oval * (1.0 + 0.04 * rb_fbm(1.4 * d + ph, 3u, 0.5) + 0.04 * rb_fbm(1.8 * d + ph.yxz, 2u, 0.5) - 0.07 * hang) * exp(0.5 * rb_blast(d));
    let ion = smoothstep(-0.7, 0.9, rb_fbm(2.4 * d + ph.zxy, 5u, 0.6));
    return RbShine(r, l, l * (0.10 + 0.9 * ion), l * (1.0 - 0.8 * ion));
  }
  let lop = dot(d, job.field);
  let al = dot(d, job.axis);
  // Where the swept slow wind is thickest it holds longest; elsewhere the fast wind has broken out through it.
  let big = rb_fbm(1.4 * d + ph.yzx, 4u, 0.5) + 0.6 * gas + 0.7 * lop;
  let cut = 1.2 - 3.1 * job.cover;
  let holds = smoothstep(cut, cut + 1.0, big);
  if (job.kind == RB_SKIN) {
    // The shock ahead of it all: a smooth skin, swollen over the gaps.
    let burst = (1.0 - smoothstep(cut - 0.5, cut + 0.5, big)) * job.around[7].w;
    let w = rb_wrinkle(e, 0.6);
    let thick = 0.5 * rb_fbm(1.1 * d + ph.zxy, 4u, 0.5) + 0.5 * gas + 0.4 * lop;
    let l = R * R * exp(1.6 * min(thick, 1.3)) * (1.0 - 0.5 * burst) * exp(0.25 * rb_fbm(5.0 * e + ph, 4u, 0.6));
    return RbShine(R * (1.0 + 0.45 * w.x + 0.10 * burst), l, l, 0.0);
  }
  // Swept slow wind, broken by the fast wind behind it: heavy clumps lag, thin gas streams on between them, so the
  // sheet runs back along the sides of each clump as its tail. Filaments lie across the way to the star.
  let q = job.around[7].w * e;
  let warp = 0.10 * rb_warp(2.6 * q + ph, 0.55);
  let k0 = rb_fbm(4.6 * (q + warp) + ph, 6u, 0.74);
  let k1 = rb_fbm(11.0 * (q + 0.6 * warp) + ph.zxy, 5u, 0.74);
  // A whole shell is one that has not broken: a thin smooth sheet with a few folds, seen mostly at its rim.
  let whole = smoothstep(0.80, 0.94, job.cover);
  let clumps = exp((1.25 * min(k0, 1.9) + 0.65 * min(k1, 1.9)) * (1.0 - 0.72 * whole));
  // Long rims of the largest cells, where broken pieces were pushed together: a few, not a net.
  let rims = rb_noise(1.9 * (q + 2.0 * warp) + ph.yxz);
  let rim = exp(-0.5 * rims * rims / 0.0036) * smoothstep(-0.3, 0.9, rb_fbm(1.7 * e + ph.yxz + 11.0, 3u, 0.5));
  let grit = exp(0.5 * rb_fbm(34.0 * q + ph, 3u, 0.8));
  let l = (0.03 + 0.35 * clumps + 1.4 * (1.0 - 0.6 * whole) * rim * exp(0.6 * k1)) * mix(grit, 1.0, 0.8 * whole) * exp(0.5 * gas) * (1.0 + 2.5 * job.stretch * al * al) * holds * R * R;
  // An unbroken sheet differs from side to side with the gas it ran into: bright where that was dense, thin elsewhere.
  let sides = exp(whole * (1.5 * rb_fbm(1.15 * e + 0.25 * warp + ph.zxy, 5u, 0.62) - 0.7 + 0.8 * lop));
  let lag = (0.055 * smoothstep(0.2, 1.8, k0) + 0.02 * smoothstep(0.3, 1.8, k1) + 0.03 * rim) * (1.0 - 0.75 * whole);
  let heavy = clamp(0.35 * k0 + 0.35 * k1, -0.9, 0.9) * (1.0 - 0.7 * whole);
  let w = rb_wrinkle(e, 0.45);
  // Dense hearts keep N+ and S+; [O III] comes from their thin outsides.
  return RbShine(R * (1.0 + 0.6 * w.x + 0.05 * (1.0 - holds) - lag), l * sides, l * sides * exp(-1.1 * heavy), l * sides * exp(1.0 * heavy));
}

// Row sums: first of the front's depth (its mean and spread set which share of the directions shines), then of the light.
@compute @workgroup_size(16)
fn rb_sum_depth(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= job.m) { return; }
  var s = vec3f(0.0);
  for (var i = 0u; i < job.m; i++) {
    let p = vec2u(i, id.x);
    let x = rb_neutral(rb_dir(p, job.m), work[rb_plane(3u) + i + job.m * id.x]);
    s += rb_solid(p, job.m) * vec3f(1.0, x, x * x);
  }
  let o = rb_rows() + 8u * id.x;
  for (var c = 0u; c < 3u; c++) { work[o + c] = s[c]; }
}
@compute @workgroup_size(1)
fn rb_cut() {
  var s = vec3f(0.0);
  for (var j = 0u; j < job.m; j++) { let o = rb_rows() + 8u * j; s += vec3f(work[o], work[o + 1u], work[o + 2u]); }
  let m = s.y / s.x;
  let sd = sqrt(max(s.z / s.x - m * m, 0.0));
  // Normal quantile of 1 - cover (Tukey's lambda form, within 0.01 for 0.05 to 0.95).
  let c = clamp(job.cover, 0.02, 0.98);
  state[2].x = m + sd * 4.91 * (pow(1.0 - c, 0.14) - pow(c, 0.14));
}
@compute @workgroup_size(8, 8)
fn rb_light(@builtin(global_invocation_id) id: vec3u) {
  let t = id.x + job.n * id.y;
  let s = rb_shine(rb_dir(id.xy, job.n));
  let o = rb_levels(0u) + 4u * t;
  work[o] = s.r;
  work[o + 1u] = s.low;
  work[o + 2u] = s.ha;
  work[o + 3u] = s.o3;
}
@compute @workgroup_size(16)
fn rb_sum_light(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= job.n) { return; }
  var s = vec4f(0.0);
  var low = 0.0;
  var lo = 1e30;
  var hi = 0.0;
  for (var i = 0u; i < job.n; i++) {
    let o = rb_levels(0u) + 4u * (i + job.n * id.x);
    let a = rb_solid(vec2u(i, id.x), job.n);
    s += a * vec4f(1.0, work[o], work[o + 2u], work[o + 3u]);
    low += a * work[o + 1u];
    lo = min(lo, work[o]);
    hi = max(hi, work[o]);
  }
  let o = rb_rows() + 8u * id.x;
  for (var c = 0u; c < 4u; c++) { work[o + c] = s[c]; }
  work[o + 4u] = lo;
  work[o + 5u] = hi;
  work[o + 6u] = low;
}
@compute @workgroup_size(1)
fn rb_total() {
  var s = vec4f(0.0);
  var low = 0.0;
  var lo = 1e30;
  var hi = 0.0;
  for (var j = 0u; j < job.n; j++) {
    let o = rb_rows() + 8u * j;
    s += vec4f(work[o], work[o + 1u], work[o + 2u], work[o + 3u]);
    lo = min(lo, work[o + 4u]);
    hi = max(hi, work[o + 5u]);
    low += work[o + 6u];
  }
  let mean = s.y / s.x;
  state[1] = vec4f(mean, s.z / s.x, s.w / s.x, low / s.x);
  // The law sets the mean radius; the gas only its shape.
  state[0] = vec4f(job.radius, job.radius * lo / mean, job.radius * hi / mean, 0.0);
}
@compute @workgroup_size(8, 8)
fn rb_norm(@builtin(global_invocation_id) id: vec3u) {
  let o = rb_levels(0u) + 4u * (id.x + job.n * id.y);
  work[o] = log(work[o] / state[1].x);
  work[o + 1u] /= max(state[1].w, 1e-30);
  work[o + 2u] /= max(state[1].y, 1e-30);
  work[o + 3u] /= max(state[1].z, 1e-30);
}
@compute @workgroup_size(8, 8)
fn rb_mip(@builtin(global_invocation_id) id: vec3u) {
  let n = job.n >> job.level;
  if (id.x >= n || id.y >= n) { return; }
  var r = 0.0;
  var ws = 0.0;
  var light = vec3f(0.0);
  for (var j = 0u; j < 4u; j++) {
    let i = 2u * id.xy + vec2u(j & 1u, j >> 1u);
    let w = rb_solid(i, 2u * n);
    let o = rb_levels(job.level - 1u) + 4u * (i.x + 2u * n * i.y);
    r += w * work[o];
    ws += w;
    light += rb_tent(i, 2u * n) * vec3f(work[o + 1u], work[o + 2u], work[o + 3u]);
  }
  let d = rb_levels(job.level) + 4u * (id.x + n * id.y);
  work[d] = r / ws;
  // As a read spreads them: the same light at every level.
  light /= 4.0 * rb_tent(id.xy, n);
  work[d + 1u] = light.x;
  work[d + 2u] = light.y;
  work[d + 3u] = light.z;
}
@compute @workgroup_size(8, 8)
fn rb_store(@builtin(global_invocation_id) id: vec3u) {
  let n = job.n >> job.level;
  if (id.x >= n + 2u || id.y >= n + 2u) { return; }
  var at = id.xy;
  if (job.level > 0u) {
    at.x += job.n + 2u;
    for (var i = 1u; i < job.level; i++) { at.y += (job.n >> i) + 2u; }
  }
  let s = rb_wrap(vec2i(id.xy) - 1, i32(n));
  let o = rb_levels(job.level) + 4u * (s.x + n * s.y);
  cells[at.x + job.row_words * at.y] = vec2u(pack2x16float(vec2f(work[o], min(work[o + 1u], 6e4))), pack2x16float(min(vec2f(work[o + 2u], work[o + 3u]), vec2f(6e4))));
}
