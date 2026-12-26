// Builds one shell's map (remnants, wind bubbles, pulsar nebulae): a front carried outward through the gas the
// march draws, then what each direction shines. CPU study: tools/remnants/remnant.cpp. Laws: physics/nebular/remnant.ts.
// Two maps come out (their layout: kinds/remnant/march.wgsl): ln radius at twice the detail, and light per direction with its
// strands, each line with a mean of exactly 1: the totals come from the law. The lines of a cooling shock are RB_LINES, written in front of this file from shock-lines.json.
struct RbJob {
  centre: vec3f, pc: f32,          // local units; pc per local unit
  axis: vec3f, stretch: f32,
  field: vec3f, along: f32,
  phase: vec3f, slope: f32,
  radius: f32, soft: f32, cover: f32, speed: f32,   // cover: for a cooled remnant, nitrogen over the sun's
  kind: u32, n: u32, sys: u32, step: u32,
  level: u32, shape: u32, steps: u32,   // shape: size of the map of radii
  m: u32,                          // the front's own grid, coarser than the maps
  around: array<vec4f, 9>,         // what the blast runs into and how it went off (makers/galaxy/physics/nebular/surroundings.ts)
}
@group(0) @binding(0) var<uniform> job: RbJob;
@group(0) @binding(1) var<storage, read_write> work: array<f32>;
@group(0) @binding(2) var<storage, read_write> cells: array<u32>;
// Table row 0 of the shell; then what the passes hand on.
@group(0) @binding(3) var<storage, read_write> state: array<vec4f, 4>;

const RB_OLD: u32 = 0u;
const RB_BALMER: u32 = 1u;
const RB_EJECTA: u32 = 2u;
const RB_THREADS: u32 = 3u;
const RB_WIND: u32 = 4u;
const RB_BOW: u32 = 5u;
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
fn rb_shape_at(l: u32) -> u32 {
  var o = rb_rows() + 16u * job.shape;
  for (var i = 0u; i < l; i++) { o += (job.shape >> i) * (job.shape >> i); }
  return o;
}
fn rb_light_at(l: u32) -> u32 {
  var o = rb_shape_at(0u) + job.shape * job.shape * 4u / 3u;
  for (var i = 0u; i < l; i++) { o += 4u * (job.n >> i) * (job.n >> i); }
  return o;
}
fn rb_strands() -> u32 { return rb_light_at(0u) + 16u * job.n * job.n / 3u; }
// Texels in a row of the copy buffers (rows are whole 256 bytes).
fn rb_shape_row(n: u32) -> u32 { return (3u * n / 2u + 4u + 31u) / 32u * 32u; }
fn rb_light_row(n: u32) -> u32 { return (5u * n / 2u + 6u + 31u) / 32u * 32u; }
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
  // The noise takes offsets from the camera's origin.
  let phi = vt_dust_field(vt_sys_row, dust_point(pl - vt_origin(job.sys), pl.z - g.d), fpl).x;
  return job.soft * log(phi + 0.02) + max(ln_disc, -20.0);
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

fn rb_noise(p: vec3f) -> f32 { return gamer_noise(0u, p) / 0.27; }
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
// e: the place on the front in mean radii; the displacement comes back over the local radius.
fn rb_wrinkle(e: vec3f, top: f32) -> f32 {
  let p = e + job.field * (dot(e, job.field) * (job.along - 1.0));
  let far = max(length(e), 0.3);
  let least = 7.0 * 3.5449077 / f32(job.shape) * far;
  var s = 0.0;
  var lam = top;
  for (var o = 0u; o < 8u && lam > least; o++) {
    let n = rb_noise(p / lam + job.phase + f32(o) * vec3f(5.3, 2.9, -1.7));
    s += job.slope * lam * (0.75 * n + 0.45 * (abs(n) - 0.8)) * min(1.0, 2.0 * (lam / least - 1.0));
    lam *= 0.52;
  }
  return s / far;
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
// Lines of a surface: where noise drawn out along ax passes through nought. Returns the distance to the nearest one along the
// sheet (t1, t2 span it), signed so that it changes sign across the line. p: place; l: spacing; keep: 1 minus how far drawn out.
fn rb_line(p: vec3f, t1: vec3f, t2: vec3f, ax: vec3f, l: f32, keep: f32, seed: vec3f) -> f32 {
  let h = 0.12 * l;
  let at = (p - ax * dot(p, ax) * keep) / l + seed;
  let a = h * (t1 - ax * dot(t1, ax) * keep) / l;
  let b = h * (t2 - ax * dot(t2, ax) * keep) / l;
  // Gradient noise is nought at every corner of its grid: a level a little off keeps the lines from running along it.
  let n = rb_noise(at) + 0.12 * rb_noise(2.7 * at + 5.0) - 0.22;
  let g = vec2f(rb_noise(at + a) + 0.12 * rb_noise(2.7 * (at + a) + 5.0), rb_noise(at + b) + 0.12 * rb_noise(2.7 * (at + b) + 5.0)) - n - 0.22;
  // Where the noise is flat its nought is a broad patch, not a line: hold it off.
  return n * h / max(length(g), 0.015);
}
// Two sets of lines in one field: the nearer line's distance, still changing sign across each.
fn rb_both(a: f32, b: f32) -> f32 { return sign(a) * sign(b) * min(abs(a), abs(b)); }

// Per direction: radius (pc), light of the plain sheet, then for two sets of strands distance and brightness.
struct RbShine { r: f32, l: vec4f, s: vec4f }
struct RbSheet { d: vec3f, F: vec4f, e: vec3f, t1: vec3f, t2: vec3f, lean: f32 }
// The front at direction d0: read a little to one side here and there, so that nothing on it keeps the round outline of one cloud.
fn rb_sheet(d0: vec3f) -> RbSheet {
  var s: RbSheet;
  let k = vec3f(rb_fbm(3.1 * d0 + job.phase, 4u, 0.6), rb_fbm(3.1 * d0 + job.phase.zxy + 6.0, 4u, 0.6), rb_fbm(3.1 * d0 + job.phase.yzx + 3.0, 4u, 0.6));
  s.d = normalize(d0 + 0.028 * k);
  s.F = rb_front(s.d);
  let u = normalize(cross(s.d, select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(s.d.x) < 0.7)));
  let v = cross(s.d, u);
  let h = 2.5 * 3.5449077 / f32(job.m);
  let g = vec2f(rb_front(normalize(s.d + h * u)).x - rb_front(normalize(s.d - h * u)).x, rb_front(normalize(s.d + h * v)).x - rb_front(normalize(s.d - h * v)).x) / (2.0 * h * s.F.x);
  // Cosine between the front's normal and its radius: a wall leaning over is hit by a slower shock.
  s.lean = 1.0 / sqrt(1.0 + dot(g, g));
  // Folds and clumps have sizes in space, not in angle: a wall that runs far out is not drawn into rays.
  s.e = d0 * clamp(s.F.x / job.radius, 0.15, 3.0);
  s.t1 = normalize(u + d0 * g.x);
  s.t2 = normalize(v + d0 * g.y);
  return s;
}
fn rb_radius_old(s: RbSheet, lam: f32, bend: vec3f) -> f32 {
  let calm = mix(0.35, 1.15, smoothstep(-0.45, 0.85, rb_fbm(1.35 * s.e + job.phase.zyx, 4u, 0.55)));
  let ax = normalize(job.field + 0.6 * job.axis + 0.45 * bend);
  let p = s.e + 0.10 * bend;
  let fold = rb_noise((p - ax * dot(p, ax) * 0.94) / lam + job.phase.yzx) + 0.6 * rb_noise((p - ax * dot(p, ax) * 0.92) / (0.6 * lam) + job.phase.yzx + 3.0);
  return s.F.x * (1.0 + rb_wrinkle(s.e, 0.45) * calm + 0.032 * lam * fold * calm);
}
fn rb_ripple() -> f32 {
  // Ripples: gas behind a cooled shock is squeezed until its field holds it, sqrt(2) v / v_A times; the layer is R / 3
  // over that, and folds with waves of about eight layers. Fast or dense: fine ripples. Slow or thin: broad ones.
  return clamp(2.6 / max(0.257 * job.speed * sqrt(max(job.around[8].z, 0.01)), 4.0), 0.05, 0.32);
}
fn rb_bend(p: vec3f, ph: vec3f) -> vec3f { return vec3f(rb_noise(1.1 * p + ph), rb_noise(1.1 * p + ph.yzx + 9.0), rb_noise(1.1 * p + ph.zxy + 5.0)); }
fn rb_shine(d: vec3f, full: bool) -> RbShine {
  let ph = job.phase;
  var o = RbShine(1.0, vec4f(0.0), vec4f(1.0, 0.0, 1.0, 0.0));
  if (job.kind == RB_EJECTA) {
    // Ejecta lit by the reverse shock: walls of cavities 0.3-0.6 of the radius, broken into knots and crooked strands.
    let q = 1.9 * d + ph;
    let c = rb_cells(q + 0.11 * rb_warp(1.3 * q, 0.6));
    o.r = job.radius * (1.0 + 0.09 * rb_fbm(1.2 * d + ph, 2u, 0.5) + 0.035 * rb_fbm(3.0 * d + ph.yxz, 2u, 0.5) - 0.10 * min(c.x, 0.5)) * exp(0.4 * rb_blast(d));
    if (!full) { return o; }
    let wd = 0.05 + 0.07 * c.y;
    let body = rb_fbm(6.0 * d + ph.yzx, 4u, 0.7);
    let big = rb_fbm(1.1 * d + ph.zxy, 4u, 0.5) + 0.8 * rb_blast(d);
    let l = (exp(-0.5 * c.x * c.x / (wd * wd)) * (0.15 + 1.2 * c.y) + 0.03) * smoothstep(-0.2, 0.7, big + 0.5 * body) * exp(body);
    let grit = 0.10 + 0.8 * smoothstep(0.7, 2.4, rb_fbm(38.0 * d + ph, 3u, 0.8));
    let s = smoothstep(-0.7, 0.7, rb_fbm(2.6 * d + ph.zyx, 5u, 0.65));
    o.l = l * grit * vec4f(0.0, 1.0 - 0.88 * s, 0.0, s);
    let sh = rb_tangents(d);
    let w = d + 0.05 * rb_warp(5.0 * d + ph, 0.6);
    let knot = exp(1.6 * rb_fbm(21.0 * d + ph.yxz, 3u, 0.8) - 1.2);
    o.s = vec4f(rb_line(w, sh[0], sh[1], vec3f(0.0), 0.085, 0.0, ph), 0.055 * knot, rb_line(w, sh[0], sh[1], vec3f(0.0), 0.05, 0.0, ph + 17.0), 0.035 * knot);
    return o;
  }
  if (job.kind == RB_THREADS) {
    let al = dot(d, job.axis);
    let e1 = 1.0 + job.stretch;
    let oval = (1.0 - 0.3 * job.stretch) / sqrt(al * al / (e1 * e1) + 1.0 - al * al);
    let grain = job.around[7].w;
    let sh = rb_tangents(d);
    let w = d + 0.09 * rb_warp(2.3 * d + ph, 0.55);
    // Threads hang inward from the skin, deepest where they are heaviest.
    let a = rb_line(w, sh[0], sh[1], vec3f(0.0), 0.62 / grain, 0.0, ph);
    let b = rb_line(w, sh[0], sh[1], vec3f(0.0), 0.44 / grain, 0.0, ph + 23.0);
    let heavy = rb_both(a, b);
    let bright = exp(1.3 * rb_fbm(2.2 * d + ph.zyx, 4u, 0.6) - 0.6);
    let hang = exp(-abs(heavy) / 0.07) * min(bright, 1.4);
    o.r = job.radius * oval * (1.0 + 0.05 * rb_fbm(1.4 * d + ph, 3u, 0.5) + 0.05 * rb_fbm(2.3 * d + ph.yxz, 3u, 0.6) - 0.10 * hang) * exp(0.5 * rb_blast(d));
    if (!full) { return o; }
    let fine = rb_both(rb_line(w, sh[0], sh[1], vec3f(0.0), 0.27 / grain, 0.0, ph + 41.0), rb_line(w, sh[0], sh[1], vec3f(0.0), 0.20 / grain, 0.0, ph + 57.0));
    let part = exp(1.5 * rb_fbm(3.7 * d + ph.yxz, 4u, 0.6) - 1.0);
    let ion = smoothstep(-0.7, 0.9, rb_fbm(2.4 * d + ph.zxy, 5u, 0.6));
    let l = 0.12 + 1.6 * exp(-0.5 * heavy * heavy / 0.0002) * bright + 0.5 * hang * bright;
    o.l = l * vec4f(1.0, 0.10 + 0.9 * ion, 1.0 - 0.8 * ion, 1.0 - 0.8 * ion);
    o.s = vec4f(heavy, 0.075 * bright, fine, 0.045 * part);
    return o;
  }
  if (job.kind == RB_BOW) {
    // Wind against the gas a star runs through (Wilkin's thin shell). No two alike: the star's speed over its wind's opens
    // or closes it, the gas's own slope pushes it to one side, and its layer flaps the more the farther it has flowed back.
    let tilt = normalize(job.axis + 0.45 * (fract(ph.y) - 0.2) * job.field);
    let ct = dot(d, tilt);
    let th = min(atan2(length(cross(d, tilt)), ct), 2.9);
    // Wilkin's curve; its own series near the nose, where the closed form is nought over nought.
    let curve = select(sqrt(max(3.0 * (1.0 - th / tan(max(th, 0.1))), 0.0)) / sin(max(th, 0.1)), 1.0 + 0.2 * th * th, th < 0.15);
    let open = 0.55 + 0.75 * fract(ph.x);
    let side = dot(d - tilt * ct, job.around[0].xyz);
    let back = smoothstep(0.5, 2.0, th);
    let flap = 0.22 * rb_noise(1.3 * d + ph) + 0.10 * rb_noise(3.1 * d + ph.zxy);
    let r = min(pow(curve, open) * exp((0.10 + 0.5 * back) * flap - 0.45 * side * (0.3 + back) * fract(ph.z)), 5.5);
    let at = r * d;
    let run = dot(at, tilt);
    // Structure moves back with the flow: patterned in space, drawn out along the axis, stronger the farther back.
    let q = (at - tilt * run) + tilt * (0.38 * run);
    let bend = 0.22 * rb_warp(0.8 * q + ph, 0.5);
    let grown = smoothstep(0.2, 1.6, th);
    let knots = rb_fbm(1.5 * (q + bend) + ph.zxy, 6u, 0.62);
    let wave = rb_noise(1.1 * at + ph.yzx) + 0.5 * rb_noise(2.6 * at + ph);
    o.r = r * (1.0 + (0.012 + 0.030 * grown) * knots + 0.045 * grown * wave);
    if (!full) { return o; }
    // It ends in rags: the flow thins, and parts of it are gone sooner than others.
    let gone = smoothstep(4.4, 1.6, r * (1.0 + 0.30 * knots + 0.35 * wave));
    let lop = exp(1.1 * job.around[0].w * job.radius * dot(d, job.around[0].xyz));
    let fall = (0.15 + 0.85 * smoothstep(-0.7, 0.9, ct)) * r * r * exp(-0.22 * r * r) * gone * lop;
    let l = fall * exp((0.30 + 0.75 * grown) * knots) * (0.35 + 0.65 * smoothstep(-1.0, 0.9, wave));
    let o3 = 0.15 + 0.85 * smoothstep(0.1, 0.9, ct);
    let low = exp(0.7 * knots);
    o.l = l * vec4f(1.0, o3 * exp(-0.5 * knots), low, low);
    let sh = rb_tangents(d);
    // Folds run with the flow, and only once it has left the nose.
    let steep = 1.0 - smoothstep(0.30, 0.80, ct);
    let slant = normalize(tilt + 0.12 * job.field);
    let flow = rb_both(rb_line(at + 0.5 * bend, sh[0], sh[1], tilt, 0.55, 0.93, ph + 11.0), rb_line(at + 0.5 * bend, sh[0], sh[1], slant, 0.34, 0.90, ph + 29.0));
    o.s = vec4f(1.0, 0.0, flow, 0.022 * exp(0.7 * knots - 0.1) * steep * (0.25 + 0.75 * grown));
    return o;
  }

  let sh = rb_sheet(d);
  let R = sh.F.x;
  let gas = sh.F.y;
  let e = sh.e;
  if (job.kind == RB_OLD) {
    let lam = rb_ripple();
    let bend = rb_bend(e, ph.yzx);
    o.r = rb_radius_old(sh, lam, bend);
    if (!full) { return o; }
    let st = e + job.field * (dot(e, job.field) * (job.along - 1.0));
    // Each direction has its own speed (v7, 100 km/s), density and column, and shines once that column can cool:
    // N_cool ~ v^4.2, set by when a shell forms in even gas. Laws: remnant.ts sectorLight.
    // A front held at RB_STEEP is the hot inside closing round an obstacle, not a shock running into gas: it hardly shines.
    let wall = 0.02 + 0.98 * smoothstep(0.76, 0.90, sh.lean);
    let clump = rb_fbm(4.0 * st + 0.35 * rb_warp(1.7 * st + ph, 0.5) + ph, 7u, 0.80);
    let v7 = 0.01 * job.speed * sh.F.z * sh.lean;
    let n = job.around[8].z * exp(min(gas, 6.0));
    let x0 = 0.4343 * log(max(sh.F.w * job.around[8].z, 1e-6)) + 0.39 - 1.824 * log(max(v7, 0.05));
    // One column decides every line; what differs is where along the cooling each stands. Fine clumps change it too.
    let x = x0 + 0.20 * rb_fbm(1.6 * st + ph, 3u, 0.5) + 0.42 * clump;
    // Ram pressure of the gas met drives the light (area over the lean); the same pressure slows the shock in a clump.
    let k = rb_lines(v7 * exp(-0.12 * clump), x) * vec4f(1.0, 1.0, job.cover, 1.0);
    // Heavy clouds slow their shock below what shows, but never evenly: thin gas round their clumps still glows.
    let slow = 0.05 + 0.95 * smoothstep(0.42, 0.78, v7 * exp(-0.30 * clump));
    let hb = 7.44 * pow(v7, 2.41) * n * exp(0.75 * clump - 0.28) * R * R / sh.lean * slow * wall;
    // Too fast to cool: hydrogen alone, faint, all round where the gas ahead is partly neutral.
    let fast = 0.14 * v7 * n * R * R * smoothstep(1.5, 2.5, v7) * smoothstep(-0.8, 0.8, rb_neutral(d, gas)) * wall;
    // Folds of a cooled sheet lie along one another: long strands that run together, part and braid, in some places only.
    let folded = smoothstep(-0.55, 0.65, rb_fbm(1.35 * e + ph.zyx, 4u, 0.55));
    let warp = 0.16 * bend + 0.035 * vec3f(rb_noise(4.3 * e + ph), rb_noise(4.3 * e + ph + 7.0), rb_noise(4.3 * e + ph + 13.0));
    // Two sets, each along an axis of its own that bends slowly: where one points out of the sheet, the other lies in it.
    let normal = cross(sh.t1, sh.t2);
    let ax = normalize(job.field + 0.6 * job.axis + 0.35 * bend);
    let cx = normalize(cross(ax, job.axis) + 0.35 * bend.yzx);
    let ay = normalize(ax + 0.14 * vec3f(0.5, -0.8, 0.6));
    let cy = normalize(cx + 0.14 * vec3f(-0.6, 0.5, 0.8));
    let lies = 1.0 - smoothstep(vec2f(0.28), vec2f(0.62), abs(vec2f(dot(normal, ax), dot(normal, cx))));
    let p = e + warp;
    let one = rb_both(rb_line(p, sh.t1, sh.t2, ax, 0.9 * lam, 0.94, ph), rb_line(p, sh.t1, sh.t2, ay, 0.5 * lam, 0.92, ph + 31.0));
    let two = rb_both(rb_line(p, sh.t1, sh.t2, cx, 0.8 * lam, 0.94, ph + 13.0), rb_line(p, sh.t1, sh.t2, cy, 0.42 * lam, 0.92, ph + 47.0));
    // The sheet between them is ribbed the same way, softly.
    let rib = 0.5 * (lies.x * rb_fbm((p - ax * dot(p, ax) * 0.88) / (0.7 * lam) + ph, 4u, 0.7) + lies.y * rb_fbm((p - cx * dot(p, cx) * 0.88) / (0.7 * lam) + ph + 9.0, 4u, 0.7));
    // A strand is bright for a while along its way, then lost.
    let b1 = exp(0.9 * rb_fbm(1.7 * e + ph.zyx, 2u, 0.5) - 0.3) * smoothstep(-0.5, 0.9, rb_fbm(3.6 * e + ph.xyz, 2u, 0.5));
    let b2 = exp(0.9 * rb_fbm(2.1 * e + ph.xzy + 4.0, 2u, 0.5) - 0.3) * smoothstep(-0.5, 0.9, rb_fbm(4.1 * e + ph.xyz + 8.0, 2u, 0.5));
    let sheet = mix(0.55, 0.45, folded) * exp(0.8 * rib);
    o.l = vec4f(sheet * hb * k.x + fast, sheet * (hb * k.y + 1e-4 * hb), sheet * hb * k.zw);
    o.s = vec4f(one, 0.12 * lam * b1 * folded * lies.x, two, 0.10 * lam * b2 * folded * lies.y);
    return o;
  }
  if (job.kind == RB_BALMER) {
    o.r = R * (1.0 + rb_wrinkle(e, 0.35));
    if (!full) { return o; }
    let neutral = exp(3.2 * min(rb_neutral(d, gas) - state[2].x, 0.9)) * exp(0.25 * rb_fbm(5.0 * e + ph, 4u, 0.5)) + 0.01;
    o.l = vec4f(neutral * sh.F.z * R * R, 0.0, 0.0, 0.0);
    let ax = normalize(job.field + 0.5 * rb_bend(e, ph));
    o.s = vec4f(rb_line(e + 0.06 * rb_warp(2.0 * e + ph, 0.5), sh.t1, sh.t2, ax, 0.22, 0.88, ph), 0.025 * exp(0.9 * rb_fbm(1.9 * e + ph.zxy, 3u, 0.6) - 0.3), 1.0, 0.0);
    return o;
  }

  // Wind bubbles. Where the swept slow wind is thickest it holds longest; elsewhere the fast wind has broken out through it.
  let lop = dot(d, job.field);
  let al = dot(d, job.axis);
  let big = rb_fbm(1.4 * d + ph.yzx, 5u, 0.6) + 0.6 * gas + 0.7 * lop;
  let cut = 1.2 - 3.1 * job.cover;
  let holds = smoothstep(cut, cut + 0.8, big);
  // Heavy clumps lag, thin gas streams on between them, so the sheet runs back along the sides of each clump as its tail.
  let q = job.around[7].w * e;
  let warp = 0.10 * rb_warp(2.6 * q + ph, 0.55);
  // Some are heaped in large folds, others crumbled fine.
  let rough = fract(ph.x * 7.3);
  let k0 = rb_fbm(mix(1.9, 3.8, rough) * (q + warp) + ph, 6u, mix(0.60, 0.72, rough));
  let k1 = rb_fbm(8.0 * (q + 0.8 * warp) + ph.zxy, 5u, 0.66);
  // A whole shell is one that has not broken: a thin smooth sheet with a few folds, seen mostly at its rim.
  let whole = smoothstep(0.80, 0.94, job.cover);
  let lag = (0.055 * smoothstep(0.2, 1.8, k0) + 0.02 * smoothstep(0.3, 1.8, k1)) * (1.0 - 0.75 * whole);
  o.r = R * (1.0 + 0.6 * rb_wrinkle(e, 0.45) + 0.05 * (1.0 - holds) - lag);
  if (!full) { return o; }
  let clumps = exp((1.25 * min(k0, 1.9) + mix(0.12, 0.45, rough) * min(k1, 1.9)) * (1.0 - 0.72 * whole));
  let l = (0.03 + 0.35 * clumps) * exp(0.5 * gas) * (1.0 + 2.5 * job.stretch * al * al) * holds * R * R;
  // An unbroken sheet differs from side to side with the gas it ran into: bright where that was dense, thin elsewhere.
  let sides = exp(whole * (1.5 * rb_fbm(1.15 * e + 0.25 * warp + ph.zxy, 5u, 0.62) - 0.7 + 0.8 * lop));
  let heavy = clamp(0.35 * k0 + 0.35 * k1, -0.9, 0.9) * (1.0 - 0.7 * whole);
  // Dense hearts keep N+ and S+, S+ the deepest; [O III] comes from their thin outsides, and from the hotter gas in the gaps.
  let gap = 0.10 * (1.0 - holds) * exp(0.8 * rb_fbm(2.2 * e + ph.yzx, 5u, 0.66)) * R * R;
  o.l = l * sides * vec4f(1.0, exp(-1.1 * heavy), exp(1.0 * heavy), exp(1.6 * heavy)) + gap * vec4f(0.10, 1.0, 0.0, 0.0);
  // Rims of the largest pieces, where they were pushed together, and folds between: a few, not a net.
  let rims = rb_line(q + 2.0 * warp, sh.t1, sh.t2, vec3f(0.0), 0.50, 0.0, ph.yxz);
  let bend = rb_bend(q, ph.zxy);
  let ax = normalize(job.axis + 0.7 * bend);
  let ay = normalize(cross(ax, job.field) + 0.5 * bend.zxy);
  let normal = cross(sh.t1, sh.t2);
  let lies = 1.0 - smoothstep(vec2f(0.40), vec2f(0.80), abs(vec2f(dot(normal, ax), dot(normal, ay))));
  let fa = rb_line(q + 1.2 * warp, sh.t1, sh.t2, ax, 0.26, 0.86, ph.zyx);
  let fb = rb_line(q + 1.2 * warp, sh.t1, sh.t2, ay, 0.22, 0.84, ph.zyx + 19.0);
  // Each set only where its lines lie in the sheet.
  let folds = select(fb, select(fa, rb_both(fa, fb), lies.y > 0.3), lies.x > 0.3);
  o.s = vec4f(rims, 0.05 * smoothstep(-0.4, 1.1, rb_fbm(1.7 * e + ph.yxz + 11.0, 4u, 0.6)) * exp(0.4 * min(k1, 1.5)), folds, mix(0.075, 0.04, rough) * exp(0.6 * min(k0, 1.5) - 0.2) * max(lies.x, lies.y) * (1.0 - 0.4 * whole));
  return o;
}
fn rb_tangents(d: vec3f) -> array<vec3f, 2> {
  let u = normalize(cross(d, select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(d.x) < 0.7)));
  return array<vec3f, 2>(u, cross(d, u));
}

// Row sums: first of the front's depth (its mean and spread set which share of the directions shines), then of radius and light.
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
// The front without the scallops its wavelets leave from texel to texel: each plane averaged with its neighbours, twice.
@compute @workgroup_size(8, 8)
fn rb_calm(@builtin(global_invocation_id) id: vec3u) {
  let plane = array<u32, 4>(0u, 3u, 4u, 5u)[job.step];
  let p = vec2i(id.xy);
  var s = 0.0;
  for (var k = 0; k < 25; k++) {
    let o = vec2i(k % 5, k / 5) - 2;
    let w = array<f32, 3>(0.375, 0.25, 0.0625);
    s += w[abs(o.x)] * w[abs(o.y)] * rb_at(plane, p + o);
  }
  work[rb_plane(1u) + id.x + job.m * id.y] = s;
}
@compute @workgroup_size(8, 8)
fn rb_calmed(@builtin(global_invocation_id) id: vec3u) {
  let t = id.x + job.m * id.y;
  work[rb_plane(array<u32, 4>(0u, 3u, 4u, 5u)[job.step]) + t] = work[rb_plane(1u) + t];
}
@compute @workgroup_size(8, 8)
fn rb_shape(@builtin(global_invocation_id) id: vec3u) {
  work[rb_shape_at(0u) + id.x + job.shape * id.y] = rb_shine(rb_dir(id.xy, job.shape), false).r;
}
@compute @workgroup_size(8, 8)
fn rb_light(@builtin(global_invocation_id) id: vec3u) {
  let t = 4u * (id.x + job.n * id.y);
  let s = rb_shine(rb_dir(id.xy, job.n), true);
  for (var c = 0u; c < 4u; c++) { work[rb_light_at(0u) + t + c] = s.l[c]; work[rb_strands() + t + c] = s.s[c]; }
}
// Lines closer together than the map can hold, or folded over by the warp, would come out as saw teeth: the distance to them
// then changes faster from texel to texel than any distance can. They dim there, and their light goes to the others.
@compute @workgroup_size(8, 8)
fn rb_tidy(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy);
  let t = rb_strands() + 4u * (id.x + job.n * id.y);
  let q = 2u * id.xy * job.shape / (2u * job.n);
  let far = clamp(exp(work[rb_shape_at(0u) + q.x + job.shape * q.y]), 0.15, 3.0);
  var most = vec2f(0.0);
  for (var k = 0; k < 8; k++) {
    let o = vec2i(select(0, select(-1, 1, (k & 1) == 0), k < 2 || k > 3), select(0, select(-1, 1, (k & 1) == 0), k > 1 && k < 4)) + select(vec2i(0), vec2i(0, select(-1, 1, k < 6)), k > 3);
    let w = rb_wrap(p + o, i32(job.n));
    let u = rb_strands() + 4u * (w.x + job.n * w.y);
    most = max(most, abs(vec2f(work[u] - work[t], work[u + 2u] - work[t + 2u])) / length(vec2f(o)));
  }
  let keep = 1.0 - smoothstep(vec2f(1.7), vec2f(3.4), most / (3.5449077 / f32(job.n) * far));
  work[t + 1u] *= keep.x;
  work[t + 3u] *= keep.y;
}
// How strongly the strands of texel t shine, drawn `wide` texels in half width.
fn rb_strand(t: u32, wide: f32) -> vec2f {
  let q = rb_strands() + 4u * t;
  let w = wide * 3.5449077 / f32(job.n);
  let s = vec2f(work[q], work[q + 2u]);
  return 0.39894228 / w * exp(-0.5 * min(s * s / (w * w), vec2f(80.0))) * vec2f(work[q + 1u], work[q + 3u]);
}
// Light of texel t of level 0 with its strands. Twin of rm_light.
fn rb_lit(t: u32, wide: f32) -> vec4f {
  let o = rb_light_at(0u) + 4u * t;
  let g = rb_strand(t, wide);
  return vec4f(work[o], work[o + 1u], work[o + 2u], work[o + 3u]) * vec4f(1.0 + g.x + 0.5 * g.y, 1.0 + 0.4 * g.x + g.y, vec2f(1.0 + 1.1 * g.x + 0.35 * g.y));
}
@compute @workgroup_size(16)
fn rb_sum_shape(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= job.shape) { return; }
  var s = vec2f(0.0);
  var lo = 1e30;
  var hi = 0.0;
  for (var i = 0u; i < job.shape; i++) {
    let r = work[rb_shape_at(0u) + i + job.shape * id.x];
    s += rb_solid(vec2u(i, id.x), job.shape) * vec2f(1.0, r);
    lo = min(lo, r);
    hi = max(hi, r);
  }
  let o = rb_rows() + 8u * id.x;
  work[o] = s.x;
  work[o + 1u] = s.y;
  work[o + 2u] = lo;
  work[o + 3u] = hi;
}
@compute @workgroup_size(1)
fn rb_mean_shape() {
  var s = vec2f(0.0);
  var lo = 1e30;
  var hi = 0.0;
  for (var j = 0u; j < job.shape; j++) {
    let o = rb_rows() + 8u * j;
    s += vec2f(work[o], work[o + 1u]);
    lo = min(lo, work[o + 2u]);
    hi = max(hi, work[o + 3u]);
  }
  let mean = s.y / s.x;
  state[1].x = mean;
  // The law sets the mean radius; the gas only its shape.
  state[0] = vec4f(job.radius, job.radius * lo / mean, job.radius * hi / mean, select(0.002, 0.008, job.kind == RB_WIND || job.kind == RB_BOW));
}
@compute @workgroup_size(16)
fn rb_sum_light(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= job.n) { return; }
  // Strands as the eye sees them close by, and as wide as a texel for the coarser levels: where lines crowd, the two differ.
  var s = vec4f(0.0);
  var broad = vec4f(0.0);
  var a = vec3f(0.0);
  for (var i = 0u; i < job.n; i++) {
    let t = i + job.n * id.x;
    let w = rb_solid(vec2u(i, id.x), job.n);
    s += w * rb_lit(t, 0.25);
    broad += w * rb_lit(t, 0.75);
    let g = rb_strand(t, 0.25);
    let q = rb_strands() + 4u * t;
    let l = work[rb_light_at(0u) + 4u * t] + work[rb_light_at(0u) + 4u * t + 1u];
    a += w * vec3f(1.0, l * (g.x + g.y), l * (work[q + 1u] + work[q + 3u]));
  }
  let o = rb_rows() + 16u * id.x;
  for (var c = 0u; c < 4u; c++) { work[o + c] = s[c]; work[o + 4u + c] = broad[c]; }
  for (var c = 0u; c < 3u; c++) { work[o + 8u + c] = a[c]; }
}
@compute @workgroup_size(1)
fn rb_total() {
  var s = vec4f(0.0);
  var broad = vec4f(0.0);
  var a = vec3f(0.0);
  for (var j = 0u; j < job.n; j++) {
    let o = rb_rows() + 16u * j;
    s += vec4f(work[o], work[o + 1u], work[o + 2u], work[o + 3u]);
    broad += vec4f(work[o + 4u], work[o + 5u], work[o + 6u], work[o + 7u]);
    a += vec3f(work[o + 8u], work[o + 9u], work[o + 10u]);
  }
  state[2] = s / a.x;
  // What the coarser levels are to be scaled by; and strands per radius, the light of those too fine to see one by one.
  state[1] = s / max(broad, vec4f(1e-30));
  state[3] = vec4f(clamp(a.y / max(a.z, 1e-30), 1.0, 60.0), 0.0, 0.0, 0.0);
}
@compute @workgroup_size(8, 8)
fn rb_norm_shape(@builtin(global_invocation_id) id: vec3u) {
  let o = rb_shape_at(0u) + id.x + job.shape * id.y;
  work[o] = log(work[o] / state[1].x);
}
@compute @workgroup_size(8, 8)
fn rb_norm(@builtin(global_invocation_id) id: vec3u) {
  let o = rb_light_at(0u) + 4u * (id.x + job.n * id.y);
  for (var c = 0u; c < 4u; c++) { work[o + c] /= max(state[2][c], 1e-30); }
}
@compute @workgroup_size(8, 8)
fn rb_mip_shape(@builtin(global_invocation_id) id: vec3u) {
  let n = job.shape >> job.level;
  if (id.x >= n || id.y >= n) { return; }
  var r = 0.0;
  var ws = 0.0;
  for (var j = 0u; j < 4u; j++) {
    let i = 2u * id.xy + vec2u(j & 1u, j >> 1u);
    let w = rb_solid(i, 2u * n);
    r += w * work[rb_shape_at(job.level - 1u) + i.x + 2u * n * i.y];
    ws += w;
  }
  work[rb_shape_at(job.level) + id.x + n * id.y] = r / ws;
}
@compute @workgroup_size(8, 8)
fn rb_mip(@builtin(global_invocation_id) id: vec3u) {
  let n = job.n >> job.level;
  if (id.x >= n || id.y >= n) { return; }
  var light = vec4f(0.0);
  for (var j = 0u; j < 4u; j++) {
    let i = 2u * id.xy + vec2u(j & 1u, j >> 1u);
    let t = i.x + 2u * n * i.y;
    let o = rb_light_at(job.level - 1u) + 4u * t;
    // Coarser levels hold the strands in their light.
    if (job.level == 1u) { light += rb_tent(i, 2u * n) * rb_lit(t, 0.75) * state[1]; }
    else { light += rb_tent(i, 2u * n) * vec4f(work[o], work[o + 1u], work[o + 2u], work[o + 3u]); }
  }
  // As a read spreads them: the same light at every level.
  light /= 4.0 * rb_tent(id.xy, n);
  let d = rb_light_at(job.level) + 4u * (id.x + n * id.y);
  for (var c = 0u; c < 4u; c++) { work[d + c] = light[c]; }
}
// Texel of level l's border square in a map of size n0.
fn rb_place(p: vec2u, n0: u32, l: u32) -> vec2u {
  var at = p;
  if (l > 0u) {
    at.x += n0 + 2u;
    for (var i = 1u; i < l; i++) { at.y += (n0 >> i) + 2u; }
  }
  return at;
}
@compute @workgroup_size(8, 8)
fn rb_store_shape(@builtin(global_invocation_id) id: vec3u) {
  let n = job.shape >> job.level;
  if (id.x >= n + 2u || id.y >= n + 2u) { return; }
  let s = rb_wrap(vec2i(id.xy) - 1, i32(n));
  let v = work[rb_shape_at(job.level) + s.x + n * s.y];
  // Two half floats that add up: one alone moves in steps of a third of a pixel, which draw ripples like a fingerprint.
  let first = unpack2x16float(pack2x16float(vec2f(v, 0.0))).x;
  let at = rb_place(id.xy, job.shape, job.level);
  let o = 2u * (at.x + rb_shape_row(job.shape) * at.y);
  cells[o] = pack2x16float(vec2f(first, v - first));
  cells[o + 1u] = 0u;
}
fn rb_put(at: vec2u, v: vec4f) {
  let o = 2u * (at.x + rb_light_row(job.n) * at.y);
  let q = clamp(v, vec4f(-6e4), vec4f(6e4));
  cells[o] = pack2x16float(q.xy);
  cells[o + 1u] = pack2x16float(q.zw);
}
@compute @workgroup_size(8, 8)
fn rb_store(@builtin(global_invocation_id) id: vec3u) {
  let n = job.n >> job.level;
  if (id.x >= n + 2u || id.y >= n + 2u) { return; }
  let s = rb_wrap(vec2i(id.xy) - 1, i32(n));
  let t = 4u * (s.x + n * s.y);
  let o = rb_light_at(job.level) + t;
  rb_put(rb_place(id.xy, job.n, job.level), vec4f(work[o], work[o + 1u], work[o + 2u], work[o + 3u]));
  if (job.level == 0u) {
    let q = rb_strands() + t;
    rb_put(id.xy + vec2u(3u * job.n / 2u + 4u, 0u), vec4f(work[q], work[q + 1u], work[q + 2u], work[q + 3u]));
  }
}
