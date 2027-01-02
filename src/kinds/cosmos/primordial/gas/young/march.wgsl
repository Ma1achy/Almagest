// #import ../../shaders/early-noise.wgsl
// source: cloud/early-universe galaxy_view.py (fields, march); kpc
struct YoungView {
  eye: vec4f,
  right: vec4f,
  up: vec4f,
  ahead: vec4f,
  e_old: vec4f,
  e_young: vec4f,
  e_neb: vec4f,
  e_clump: vec4f,
  kap: vec4f,
  scatter: vec4f,
  shape0: vec4f,
  shape1: vec4f,
  shape2: vec4f,
  shape3: vec4f,
  strip: vec4f,
  clumps: array<vec4f, 52>,
}

@group(0) @binding(0) var<uniform> u: YoungView;
@group(0) @binding(1) var<storage, read_write> picture: array<vec4f>;

const PI_Y: f32 = 3.14159265359;

struct GalaxyFields {
  old_star: f32,
  young_star: f32,
  nebula: f32,
  gas: f32,
  clump: f32,
}

fn cosh_f(x: f32) -> f32 {
  let e = exp(min(abs(x), 20.0));
  return 0.5 * (e + 1.0 / e);
}

fn young_fields(pos_in: vec3f, octaves: f32) -> GalaxyFields {
  var p = pos_in;
  let rd = u.shape0.x;
  let th = u.shape0.y;
  let settled = u.shape0.z;
  let arms = u.shape0.w;
  let pitch = u.shape1.x;
  let bar = u.shape1.y;
  let bulge = u.shape1.z;
  let rb = u.shape1.w;
  let qb = u.shape2.x;
  let clumpy = u.shape2.y;
  let sg = u.shape2.z;
  let twist = u.shape2.w;
  let bury = u.shape3.x;
  let seed = bitcast<i32>(u.shape3.w);

  let warp_amp = 0.55 * (1.0 - settled) * rd;
  if (warp_amp > 0.02 * rd) {
    let wk = 0.45 / rd;
    let wx = early_sample(p.x * wk + 3.1, p.y * wk, p.z * wk, seed + 50) * warp_amp * 2.0;
    let wy = early_sample(p.x * wk, p.y * wk + 9.2, p.z * wk, seed + 51) * warp_amp * 2.0;
    let wz = early_sample(p.x * wk, p.y * wk, 5.5, seed + 52) * warp_amp * 1.1;
    p += vec3f(wx, wy, wz);
  }

  let r2 = p.x * p.x + p.y * p.y;
  let rad = sqrt(r2) + 1e-9;
  let h = th * rd * (0.75 + 0.25 * rad / rd);
  var arm = 1.0;
  var arm_g = 1.0;
  if (arms > 0.0) {
    let w_arm = fbm(vec3f(p.x * 0.55 / rd, p.y * 0.55 / rd, 2.2), seed + 60, 2.0, 0.6) * 0.5;
    var s = cos(arms * (atan2(p.y, p.x) - log(rad / rd + 0.12) / pitch - twist) + w_arm * 1.6);
    let amp = min(1.0, rad / (0.7 * rd)) * exp(-pow(rad / (4.2 * rd), 4.0));
    s += 0.25 * s * abs(s);
    arm = 1.0 + 0.30 * amp * s;
    arm_g = exp(1.9 * amp * (1.0 - 0.8 * bury) * (s - 0.6));
  }

  var disc = exp(-sqrt(r2 + 0.01 * rd * rd) / rd);
  if (rad > 3.6 * rd) {
    let ex = rad / rd - 3.6;
    disc *= exp(-0.55 * ex - 0.3 * ex * ex);
  }
  let ch = cosh_f(min(abs(p.z) / h, 20.0));
  let vert = 1.0 / (ch * ch * h);
  var old_s = (1.0 - bulge) * disc * vert * arm / (4.0 * PI_Y * rd * rd);
  if (bar > 0.0) {
    let bar_l = 1.1 * rd;
    let ct = cos(twist);
    let st = sin(twist);
    let xb = p.x * ct + p.y * st;
    let yb = -p.x * st + p.y * ct;
    let eb = (xb / bar_l) * (xb / bar_l) + (yb / (0.32 * bar_l)) * (yb / (0.32 * bar_l)) + (p.z / (0.28 * bar_l)) * (p.z / (0.28 * bar_l));
    old_s += bar * (1.0 - bulge) * 0.7 * exp(-1.6 * eb) / (0.32 * 0.28 * bar_l * bar_l * bar_l * 2.75);
  }
  let rs = sqrt(r2 + (p.z / qb) * (p.z / qb));
  let rsb = rs + rb;
  old_s += bulge * rb / (2.0 * PI_Y * qb) / (rs + 0.03 * rb) / (rsb * rsb * rsb);

  let hg = h * (0.35 + 0.45 * (1.0 - settled) + 1.7 * bury);
  let vg_exp = exp(-0.5 * (p.z / hg) * (p.z / hg));
  if (vg_exp < 1e-4) {
    return GalaxyFields(old_s, 0.0, 0.0, 0.0, 0.0);
  }
  let vg = vg_exp / hg;

  let k = 1.0 / (0.42 * rd * (0.5 + 0.8 * clumpy));
  let sh = settled * 1.1 * log(rad / rd + 0.3);
  let csh = cos(sh);
  let ssh = sin(sh);
  let xs = p.x * csh - p.y * ssh;
  let ys = p.x * ssh + p.y * csh;
  let q1 = early_sample(xs * k * 0.7, ys * k * 0.7, p.z * k, seed + 1);
  let q2 = early_sample(xs * k * 0.7 + 5.2, ys * k * 0.7 + 1.3, p.z * k, seed + 2);
  let n_val = fbm(vec3f((xs + q1 * 0.8 / k) * k, (ys + q2 * 0.8 / k) * k, p.z * k * 1.4), seed + 3, octaves, 0.62);
  let r_val = ridge(vec3f((xs + q2 * 0.6 / k) * k * 1.3, (ys + q1 * 0.6 / k) * k * 1.3, p.z * k * 1.8), seed + 20, max(octaves - 0.5, 1.0), 0.62);

  let core_hole = select(0.0, settled, bulge > 0.1);
  var dg = exp(-rad / (1.5 * rd)) * vg * (1.0 - 0.8 * exp(-pow(rad / (0.45 * rd), 2.0)) * core_hole);
  if (rad > 3.2 * rd) {
    let eg = rad / rd - 3.2;
    dg *= exp(-0.8 * eg * eg);
  }
  if (settled < 0.75) {
    let cav = early_sample(xs * k * 0.55 + 11.0, ys * k * 0.55, p.z * k * 0.55, seed + 77);
    dg *= 1.0 - (1.0 - settled / 0.75) * 0.97 / (1.0 + exp(clamp(-(cav - 0.02) * 16.0, -40.0, 40.0)));
  }

  var gas = dg * exp(sg * n_val - 0.5 * sg * sg) * (0.35 + 0.5 * bury + 2.6 * r_val * r_val) * arm_g;
  let young_s = dg * exp(1.4 * (sg * n_val - 0.7 * sg * sg)) * pow(arm_g, 1.4) * (0.25 + 2.2 * r_val) * exp(-rad / (3.0 * rd));
  var cl = 0.0;
  var neb = 0.0;
  var hole = 1.0;

  for (var i = 0u; i < 26u; i++) {
    let ca = u.clumps[2u * i];
    let cb = u.clumps[2u * i + 1u];
    let cs = ca.w;
    let cw = cb.x;
    let gone = cb.y;
    if (cs <= 0.0 || cw <= 0.0) { continue; }
    let fl = max(1.0, cs / (1.3 * h * (1.0 - 0.75 * bury)));
    let dx = p.x - ca.x;
    let dy = p.y - ca.y;
    let dz = (p.z - ca.z * (1.0 - 0.85 * bury)) * fl;
    var d2 = (dx * dx + dy * dy + dz * dz) / (cs * cs);
    if (d2 > 40.0) { continue; }
    d2 *= exp(0.9 * (0.38 - r_val) + 0.22 * n_val);
    let cs3 = cs * cs * cs;
    let b = cw * fl / (15.75 * cs3) * exp(-0.5 * d2) * (0.35 + 2.0 * r_val * r_val + 0.25 * exp(0.8 * n_val));
    let dist = sqrt(d2);
    cl += b;
    let shell_neb = (dist - 1.6 - 0.7 * gone) / 0.75;
    neb += b * 0.6 + cw / (30.0 * cs3) * exp(-shell_neb * shell_neb) * (0.05 + 3.5 * r_val * r_val);
    hole *= 1.0 - 0.8 * (1.0 - 0.85 * bury) * exp(-0.5 * d2 / 1.6);
    let shell_gas = (dist - 2.0 - 0.7 * gone) / 0.8;
    gas += (0.22 + 1.6 * bury * bury) * cw / (30.0 * cs3) * exp(-shell_gas * shell_gas) * (0.1 + 3.0 * r_val * r_val);
  }

  return GalaxyFields(old_s, young_s, neb, gas * hole, cl);
}

fn step_len(ext: f32, dt: f32) -> f32 {
  let tau = ext * dt;
  if (tau > 1e-4) {
    return (1.0 - exp(-tau)) / ext;
  }
  return dt;
}

@compute @workgroup_size(8, 8)
fn cs_young(@builtin(global_invocation_id) id0: vec3u) {
  let width = u32(u.right.w);
  let height = u32(u.up.w);
  let id = vec2u(id0.x, id0.y + u32(u.strip.x));
  if (id.x >= width || id.y >= height) { return; }

  let tan_y = u.ahead.w;
  let tan_x = tan_y * f32(width) / f32(height);
  let vx = (2.0 * (f32(id.x) + 0.5) / f32(width) - 1.0) * tan_x;
  let vy = (1.0 - 2.0 * (f32(id.y) + 0.5) / f32(height)) * tan_y;
  let dir = normalize(u.ahead.xyz + vx * u.right.xyz + vy * u.up.xyz);
  let eye = u.eye.xyz;
  let rmax = u.scatter.w;
  let zmax = u.shape3.y;

  let qb = dot(eye, dir);
  let disc = qb * qb - dot(eye, eye) + rmax * rmax;
  let idx = id.y * width + id.x;
  let base = picture[idx].rgb;
  if (disc <= 0.0) {
    picture[idx] = vec4f(base, 1.0);
    return;
  }
  let root = sqrt(disc);
  var t0 = max(-qb - root, 0.0);
  var t1 = -qb + root;
  if (abs(dir.z) > 1e-6) {
    let za = (-zmax - eye.z) / dir.z;
    let zb = (zmax - eye.z) / dir.z;
    t0 = max(t0, min(za, zb));
    t1 = min(t1, max(za, zb));
  } else if (abs(eye.z) > zmax) {
    t1 = t0;
  }

  if (t1 <= t0) {
    picture[idx] = vec4f(base, 1.0);
    return;
  }

  let steps = u32(u.eye.w);
  let dt = (t1 - t0) / f32(steps);
  let jitter = f32(early_hash(i32(id.x), i32(id.y), 0, 7)) / 4294967296.0;
  let foot_scale = u.shape3.z;
  var sum = vec3f(0.0);
  var tr = vec3f(1.0);

  for (var i = 0u; i < steps; i++) {
    let t = t0 + (f32(i) + jitter) * dt;
    let pos = eye + t * dir;
    let foot = max(2.0 * t * tan_y / f32(height), 0.5 * dt);
    let octaves = clamp(log2(foot_scale / foot) - 0.5, 1.5, 8.0);
    let f = young_fields(pos, octaves);
    let f_old = f.old_star * u.e_old.w;
    let f_yng = f.young_star * u.e_young.w;
    let f_neb = f.nebula * u.e_neb.w;
    let f_gas = f.gas * u.kap.w;
    let f_cl = f.clump * u.e_clump.w;
    let ext = f_gas * u.kap.xyz;
    let scat = 0.45 * ext * u.scatter.xyz * exp(-length(pos.xy) / u.shape0.x);
    let em = f_old * u.e_old.xyz + f_yng * u.e_young.xyz + f_neb * u.e_neb.xyz + f_cl * u.e_clump.xyz + scat;
    let sl = vec3f(step_len(ext.x, dt), step_len(ext.y, dt), step_len(ext.z, dt));
    sum += tr * em * sl;
    tr *= exp(-ext * dt);
    if (tr.y < 1e-3) { break; }
  }

  picture[idx] = vec4f(sum + base, dot(tr, vec3f(1.0 / 3.0)));
}
