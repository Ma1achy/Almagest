// source: cloud/spacecraft fire.rs `Jet`, as engine/body/shaders/fume.wgsl drew it at e0d9805e3; metres in the frame of the craft
const PLUME_STEPS: u32 = 44u;
const PLUME_LOOK: u32 = 48u;
const PLUME_FALL_STEPS: u32 = 130u;
struct Plume {
  first: u32, warm: u32, at: vec3f, re: f32, dir: vec3f, all: f32, x: vec3f, t0: f32, y: vec3f, rho: f32,
  grit: f32, mach: f32, over: f32, pa: f32, ran: f32, long: f32, theta: f32, film: f32, on: f32, wide: f32, burn: u32, mouths: u32,
  um: vec3f, seed: u32, scale: vec3f, suns: u32, shock: vec3f,
}
struct PlumeGas { take: vec3f, any: bool, toss: vec3f, kelvin: f32, own: vec3f }
struct PlumePath { eye: vec3f, way: vec3f, fromM: f32, stepM: f32, done: u32, dice: f32 }
var<private> plume: Plume;
var<private> plumePaths: array<PlumePath, CUSTOM_VOLS>;
var<private> plumeSteps: u32;

fn plume_row(row: u32) -> vec4f { return volume_store[plume.first + row]; }
fn plume_begin() { plumeSteps = 0u; }
fn plume_reading(reading: u32) -> u32 { return select(select(0u, plumeSteps, reading == 2u), min(plumeSteps, 1u), reading == 254u); }
fn plume_load(blocks: vec4u) {
  plume.first = blocks.x; plume.warm = blocks.y;
  let a = plume_row(0u); let b = plume_row(1u); let c = plume_row(2u); let d = plume_row(3u); let e = plume_row(4u); let f = plume_row(5u); let g = plume_row(6u); let h = plume_row(7u); let i = plume_row(8u);
  plume.at = a.xyz; plume.re = a.w; plume.dir = b.xyz; plume.all = b.w; plume.x = c.xyz; plume.t0 = c.w; plume.y = d.xyz; plume.rho = d.w;
  plume.grit = e.x; plume.mach = e.y; plume.over = e.z; plume.pa = e.w; plume.ran = f.x; plume.long = f.y; plume.theta = f.z; plume.film = f.w;
  plume.on = g.x; plume.wide = g.y; plume.burn = u32(g.z); plume.mouths = u32(g.w); plume.um = h.xyz; plume.seed = u32(h.w);
  plume.scale = i.xyz; plume.suns = u32(i.w); plume.shock = plume_row(9u).xyz;
}
fn plume_body(kelvin: f32) -> vec3f {
  let x = clamp(log(max(kelvin, PLUME_COLD) / PLUME_COLD) / PLUME_SPAN * f32(PLUME_WARMTHS - 1u), 0.0, f32(PLUME_WARMTHS) - 1.001);
  let i = plume.warm + u32(x);
  return exp(mix(volume_store[i].xyz, volume_store[i + 1u].xyz, fract(x)));
}
fn plume_edge(s: f32) -> f32 {
  let r = plume.all; let big = r * clamp(0.62 * sqrt(plume.over), 1.0, 60.0); let a = max(tan(plume.theta), 0.0);
  let open = select(r * plume.theta * (1.0 - exp(-s / r)), max(big - r, 0.0) * (1.0 - exp(-s * a / max(big - r, 1e-6))), a > 1e-3);
  return r + open + s * select(0.03, 0.075, plume.pa > 500.0);
}
fn plume_sq(x: f32) -> f32 { return x * x; }
fn plume_mouth(i: u32) -> vec2f { let row = plume_row(PLUME_MOUTHS_ROW + i / 2u); return select(row.xy, row.zw, (i & 1u) == 1u); }

fn plume_gas(s: f32, u: f32, w: f32, foot: f32) -> PlumeGas {
  var o = PlumeGas(vec3f(0.0), false, vec3f(0.0), 0.0, vec3f(0.0));
  if (s < 0.0 || s > plume.long) { return o; }
  let rr = sqrt(u * u + w * w); let env = plume_edge(s);
  if (rr > env * 1.35) { return o; }
  let re = plume.re; let all = plume.all; let f = s / plume.long; let vac = plume.pa < 500.0; let many = plume.mouths > 1u;
  let cell = select(2.44 * re * sqrt(max(plume.mach * plume.mach - 1.0, 0.2)), 0.0, vac);
  let sc = max(env, re * 0.8);
  let rough = made_fbm(vec3f(u / sc * 1.5, w / sc * 1.5, (s - plume.ran) / (max(all, re) * 3.6)), 6u, 0.62, foot / sc * 1.5, plume.seed);
  let calm = made_step(0.0, 7.0 * all, s); let wob = rough * mix(0.03, 0.42, calm);
  let own = 1.0 - made_step(2.2 * all, 7.0 * all, s);
  var near = 9.0;
  if (own > 0.0 && many) {
    let rj = re + max(env - all, -0.1 * re) + s * 0.06;
    for (var i = 0u; i < plume.mouths; i++) { near = min(near, length(vec2f(u, w) - plume_mouth(i)) / rj); }
  }
  let far = rr / env;
  let x = select(far, select(far, near * own + far * (1.0 - own), near < 9.0), many) + wob;
  let body = 1.0 - made_step(select(mix(0.72, 0.42, calm), 0.0, vac), 1.16, x);
  if (body <= 0.0) { return o; }
  let thin0 = f32(plume.mouths) * re * re / (env * env); let thin = select(pow(thin0, 0.55), thin0, vac);
  let conc = plume.rho * select(clamp(plume.over, 0.6, 4.0) * min(thin, 1.0), thin * pow(max(1.0 - far * far, 0.0), 3.0) * 2.2, vac);
  let airy = made_step(4e3, 6e4, plume.pa); let rim = made_step(0.45, 0.95, x) * calm; let mixed = clamp(rim + made_step(0.05, 0.35, f), 0.0, 1.0);
  var more = 480.0;
  if (plume.burn == 0u) { more = 150.0; } else if (plume.burn == 1u) { more = 500.0; } else if (plume.burn == 2u) { more = 650.0; }
  let cool = mix(1.0, 0.42, made_step(0.38, 1.05, f + 0.22 * rough));
  var t = (plume.t0 + more * airy * mixed) * cool * (1.0 + 0.10 * rough * calm);
  if (vac) { t = plume.t0 * max(pow(thin, 0.22), 0.05); }
  var dim = body * (1.0 - made_step(0.55, 1.0, f + 0.25 * rough)); let k0 = select(far, near, many);
  if (cell > 0.0) {
    let i = s / cell; let fade = exp(-i / 3.6); let ph = fract(i); let disc = exp(-plume_sq((ph - 0.93) / 0.10)) + exp(-plume_sq((ph + 0.07) / 0.10));
    let cone = 1.0 - made_step(0.10, 0.75, k0 - 0.32 * (0.5 - abs(ph - 0.5))); let hit = disc * cone * fade * made_step(0.02, 0.4, i);
    t += 900.0 * hit; dim *= 1.0 + 1.6 * hit;
    if (plume.burn != 0u) { o.own += plume.shock * (hit * plume.rho * 60.0 * plume.on); }
  }
  let soot = conc * plume.grit * dim * plume.on * select(1.0, 1.0 - 0.5 * made_step(0.55, 1.0, f), mixed > 0.0 && plume.burn != 0u);
  if (plume.burn == 0u) {
    let e = 3.0 * soot / (4.0 * 3900.0 * 1.6e-6) * 1.6;
    o.take = vec3f(e * 0.25); o.toss = vec3f(e * 0.75);
  } else { o.take = 4.9 * soot / 1800.0 / (plume.um * 1e-6); }
  if (plume.film > 0.0) {
    let g = made_step(0.70, 0.92, k0) * (1.0 - made_step(1.6 * re, 4.5 * re, s + rough * 2.0 * re));
    t = mix(t, 1150.0, g); o.take *= 1.0 + 2.0 * g;
  }
  let gasl = conc * dim * plume.on;
  if (plume.um.y < 0.8) {
    var hue = vec3f(1.0, 0.75, 0.75); var much = 60.0;
    if (plume.burn == 0u || plume.burn > 6u) { hue = vec3f(0.0); }
    else if (plume.burn == 1u) { hue = vec3f(0.55, 0.50, 1.0); much = 26.0; }
    else if (plume.burn == 2u) { hue = vec3f(0.75, 0.55, 1.25); much = 110.0; }
    else if (plume.burn == 5u) { hue = vec3f(1.0, 0.72, 0.55); much = 30.0; }
    else if (plume.burn == 6u) { hue = vec3f(0.55, 0.50, 1.0); much = 3.0; }
    o.own += hue * plume.scale * (gasl * much * (0.35 + airy * mixed + 0.4 * (1.0 - calm)));
  } else if (plume.um.y > 3.0) { o.take += vec3f(gasl * 6.0); }
  if (vac) { o.toss += vec3f(conc * dim * select(1.6, 0.9, plume.burn == 5u)); }
  o.any = true; o.kelvin = t;
  return o;
}

// source: cloud/spacecraft fire.rs `Entry`, the air before and behind a blunt body that falls into it; the gas streams along dir
const PLUME_FALLS: u32 = 8u;
fn plume_fall(p: vec3f, foot: f32) -> PlumeGas {
  var o = PlumeGas(vec3f(0.0), false, vec3f(0.0), 0.0, vec3f(0.0));
  let r = plume.re; let s = -dot(p, plume.dir); let u = dot(p, plume.x); let w = dot(p, plume.y); let rr = length(vec2f(u, w)); let back = 0.16 * r - s;
  if (back < 0.0) { return o; }
  let shock = r * 1.12 * min(sqrt(back / (r * 0.55)), 1.0 + 0.16 * pow(max(back / r, 0.0), 0.62));
  if (rr > shock * 1.15) { return o; }
  let k = plume.rho * 1.2e3 * pow(plume.mach / 7600.0, 5.0);
  let rough = made_fbm(vec3f(u / r * 2.2, w / r * 2.2, (s + plume.ran) / r * 0.35), 6u, 0.62, foot / r * 2.2, 211u); let bow = s + rr * rr / (3.8 * r);
  let lay = max(0.75 + 0.9 * rough, 0.1) * exp(-plume_sq((rr - shock * 0.96) / (0.10 * r + 0.05 * back))) * exp(-back / (1.3 * r))
    + 7.0 * exp(-abs(bow / (0.055 * r))) * made_step(-0.32 * r, 0.02 * r, s) * (1.0 - made_step(shock * 0.85, shock * 1.1, rr));
  let wake = made_step(0.0, 0.4 * r, -s) * exp(-plume_sq(plume_sq((rr + 0.35 * r * rough) / (r * (0.62 + 0.03 * back / r))))) * exp(-back / (plume.long * 0.30)) * pow(max(0.35 + 2.1 * rough, 0.0), 1.3) * 1.6;
  o.any = lay > 1e-3 || wake > 1e-3;
  o.take = vec3f(0.9, 1.0, 1.18) * (0.22 * k * wake / r); o.kelvin = plume.t0 * 0.93 * exp(-back / (plume.long * 0.8));
  if (plume.um.y < 0.8) { o.own = (vec3f(1.0, 0.42, 0.30) * lay + vec3f(1.0, 0.36, 0.20) * wake * 0.25) * (k * 90.0 / r) * plume.scale; }
  return o;
}

fn plume_span(slot: u32, primOff: u32, frameRay: vec3f, eyeF: vec3f, opaqueM: f32, seed: f32) -> vec2f {
  let none = vec2f(1.0, 0.0);
  plume_load(bitcast<vec4u>(prim_data[primOff + 3u]));
  let q = eyeF * prim_data[primOff + 1u].x - plume.at; let d = frameRay;
  if (plume.burn == PLUME_FALLS) {
    let c = q - plume.dir * (plume.long * 0.45); let b = dot(c, d); let h = b * b - dot(c, c) + plume.wide * plume.wide;
    if (h <= 0.0) { return none; }
    let near = max(-b - sqrt(h), 0.0); let far = min(-b + sqrt(h), opaqueM);
    if (far <= near) { return none; }
    plumePaths[slot] = PlumePath(q, d, near, (far - near) / f32(PLUME_FALL_STEPS), 0u, seed);
    return vec2f(near, far);
  }
  let qs = dot(q, plume.dir); let ds = dot(d, plume.dir); let qp = q - plume.dir * qs; let dp = d - plume.dir * ds;
  let a = dot(dp, dp); let b = dot(qp, dp); let r = plume.wide; let disc = b * b - a * (dot(qp, qp) - r * r);
  if (disc <= 0.0 && a > 1e-9) { return none; }
  var t0 = 0.0; var t1 = opaqueM;
  if (a > 1e-9) { t0 = max(t0, (-b - sqrt(disc)) / a); t1 = min(t1, (-b + sqrt(disc)) / a); }
  if (abs(ds) > 1e-7) { let x = -qs / ds; let y = (plume.long - qs) / ds; t0 = max(t0, min(x, y)); t1 = min(t1, max(x, y)); } else if (qs < 0.0 || qs > plume.long) { return none; }
  if (t1 <= t0) { return none; }
  let dt = (t1 - t0) / f32(PLUME_LOOK); var a0 = -1.0; var a1 = t0;
  for (var i = 0u; i <= PLUME_LOOK; i++) {
    let t = t0 + dt * f32(i); let p = q + d * t; let s = dot(p, plume.dir);
    if (length(p - plume.dir * s) < plume_edge(max(s, 0.0)) * 1.3) { if (a0 < 0.0) { a0 = max(t - dt, t0); } a1 = min(t + dt, t1); }
  }
  if (a0 < 0.0) { return none; }
  plumePaths[slot] = PlumePath(q, d, a0, (a1 - a0) / f32(PLUME_STEPS), 0u, seed);
  return vec2f(a0, a1);
}

fn plume_go(slot: u32, primOff: u32, toM: f32, last: bool) -> VolumePart {
  let path = plumePaths[slot]; var part = VolumePart(vec3f(0.0), vec3f(1.0), 0u); var i = path.done;
  if (!last && path.fromM + path.stepM * f32(i + 1u) > toM) { return part; }
  plume_load(bitcast<vec4u>(prim_data[primOff + 3u]));
  let falls = plume.burn == PLUME_FALLS; let steps = select(PLUME_STEPS, PLUME_FALL_STEPS, falls);
  let h = path.stepM;
  for (; i < steps && (last || path.fromM + h * f32(i + 1u) <= toM); i++) {
    let t = path.fromM + h * (f32(i) + path.dice); let p = path.eye + path.way * t; let s = dot(p, plume.dir);
    let foot = t / compose_cfg.focalPx; var gas: PlumeGas;
    if (falls) { gas = plume_fall(p, foot); } else { gas = plume_gas(s, dot(p, plume.x), dot(p, plume.y), foot); }
    plumeSteps += 1u; part.samples += 1u;
    if (!gas.any) { continue; }
    var source = plume_body(gas.kelvin) * gas.take + gas.own;
    if (gas.toss.y > 0.0) {
      for (var k = 0u; k < plume.suns; k++) {
        source += gas.toss * plume_row(PLUME_SUNS_ROW + 2u * k + 1u).xyz * phase_hg(dot(path.way, plume_row(PLUME_SUNS_ROW + 2u * k).xyz), 0.55);
      }
    }
    let x = (gas.take + gas.toss) * h; let w = select(vec3f(1.0), (1.0 - exp(-x)) / max(x, vec3f(1e-9)), x > vec3f(1e-4));
    part.light += part.transmission * source * w * h; part.transmission *= exp(-x);
  }
  plumePaths[slot].done = i;
  return part;
}
