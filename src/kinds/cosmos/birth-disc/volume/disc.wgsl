// #import ../../../../core/math/integration/ray-step.wgsl
// #import ../../../../core/math/integration/erf.wgsl
// #import ../../../../core/math/geometry/crowded.wgsl
// #import ../../../../core/physics/light/emission/ratio.wgsl
// #import ../../../../engine/render/shaders/phase.wgsl
// source: 5e7786bb6 kinds/cosmos/birth-disc/march.wgsl after planet-discs-3/light.py; astronomical units
const BIRTH_STEPS: f32 = 768.0;
// source: MEASURED on the disc of seed 23 from 12 degrees above it, beside a picture of four times as many steps: a ray that grows its steps in thinner air than row 13 tells, and three times at most, comes to the lit faces with half the error that it had at five times and ten times this air, for a twelfth more steps
const BIRTH_GROWS: f32 = 3.0;
const BIRTH_SCALE: f32 = 1.0 / 65536.0;

struct BirthRay { from_star: vec3f, way: vec3f, at: f32, end: f32, seed: f32, grow: f32, reads: u32, through: vec3f }
var<private> birth_rays: array<BirthRay, CUSTOM_VOLS>;
var<private> birth_steps: u32;
fn birth_begin() { birth_steps = 0u; }
fn birth_reading(reading: u32) -> u32 { return select(0u, birth_steps, reading == 2u); }
fn birth_rows_at(primOff: u32) -> u32 { return bitcast<vec4u>(prim_data[primOff + 3u]).w; }

fn birth_span(slot: u32, primOff: u32, frameRay: vec3f, eyeF: vec3f, opaqueM: f32, seed: f32) -> vec2f {
  let row = birth_rows_at(primOff);
  let x = volume_store[row];
  let y = volume_store[row + 1u];
  let z = volume_store[row + 2u];
  let au = volume_store[row + 12u].z;
  let rel = (eyeF - vec3f(x.w, y.w, z.w)) * (prim_data[primOff + 1u].x / au);
  let q = vec3f(dot(rel, x.xyz), dot(rel, y.xyz), dot(rel, z.xyz));
  let way = vec3f(dot(frameRay, x.xyz), dot(frameRay, y.xyz), dot(frameRay, z.xyz));
  let reach = volume_store[row + 3u].z;
  let b = dot(q, way);
  let past = q - b * way;
  let half2 = reach * reach - dot(past, past);
  if (half2 <= 0.0) { return vec2f(1.0, 0.0); }
  let near = max(-b - sqrt(half2), 1e-6);
  let end = min(-b + sqrt(half2), opaqueM / au);
  if (!(end > near)) { return vec2f(1.0, 0.0); }
  birth_rays[slot] = BirthRay(q, way, near, end, seed, 1.0, 0u, vec3f(1.0));
  return vec2f(near, end) * au;
}

fn birth_cell(base: u32, i: u32) -> vec4f {
  let pair = bitcast<vec4u>(volume_store[base + (i >> 1u)]);
  let words = select(pair.xy, pair.zw, (i & 1u) == 1u);
  return vec4f(unpack2x16float(words.x), unpack2x16float(words.y));
}
struct BirthAt { radius: f32, height: f32, turn: f32 }
struct BirthEight { i: vec3u, k: vec3u, f: vec3f }
fn birth_eight(at: vec3f, n: vec3f) -> BirthEight {
  let a = clamp(at.x, 0.0, n.x - 1.001);
  let b = clamp(at.y, 0.0, n.y - 1.001);
  let c = at.z - floor(at.z / n.z) * n.z;
  let i = vec3u(vec3f(a, b, c));
  return BirthEight(i, vec3u(i.x + 1u, i.y + 1u, (i.z + 1u) % u32(n.z)), fract(vec3f(a, b, c)));
}
fn birth_grid(row: u32, at: BirthAt) -> vec4f {
  let size = volume_store[row + 4u];
  let n = size.xyz;
  let a = at.radius - 0.5;
  let b = (at.height + 1.0) * 0.5 * n.y - 0.5;
  if (a > n.x - 1.0 || b < 0.0 || b > n.y - 1.0) { return vec4f(0.0); }
  let e = birth_eight(vec3f(a, b, at.turn * n.z - 0.5), n);
  let base = bitcast<u32>(size.w);
  let wide = vec2u(u32(n.z), u32(n.x) * u32(n.z));
  var sum = vec4f(0.0);
  for (var k = 0u; k < 4u; k++) {
    let r = select(e.i.x, e.k.x, (k & 1u) == 1u);
    let t = select(e.i.y, e.k.y, k > 1u);
    let w = select(1.0 - e.f.x, e.f.x, (k & 1u) == 1u) * select(1.0 - e.f.y, e.f.y, k > 1u);
    let first = t * wide.y + r * wide.x;
    sum += w * mix(birth_cell(base, first + e.i.z), birth_cell(base, first + e.k.z), e.f.z);
  }
  return sum * BIRTH_SCALE;
}
// source: photoreal/tools/objects/planet-discs-2/sand.py. The sheet is thinner than a step, so a step is told how much of it lies between its ends, at the place where it goes through
fn birth_sheet(row: u32, from_star: vec3f, way: vec3f, at: f32, ds: f32) -> f32 {
  let n = volume_store[row + 4u].xyz;
  let law = volume_store[row + 3u];
  let middle = from_star + (at + 0.5 * ds) * way;
  let first = birth_sheet_cell(row, middle, n, law);
  let face = vec3f(first.zw, 0.0);
  let up = sqrt(max(1.0 - dot(face, face), 0.0));
  let high = dot(middle.xy, face.xy) + middle.z * up;
  let rise = dot(way.xy, face.xy) + way.z * up;
  let met = clamp(-high / (select(-1.0, 1.0, rise >= 0.0) * max(abs(rise), 1e-9)), -0.5 * ds, 0.5 * ds);
  let sheet = birth_sheet_cell(row, middle + met * way, n, law);
  let wide = 0.70710678 / max(sheet.y, 1e-4);
  let half_ = 0.5 * abs(rise) * ds;
  if (half_ * wide < 0.1) { return sheet.x * wide * 0.56418958 * exp(-min(high * high * wide * wide, 80.0)); }
  return sheet.x * 0.25 * (erf((high + half_) * wide) - erf((high - half_) * wide)) / half_;
}
fn birth_sheet_cell(row: u32, p: vec3f, n: vec3f, law: vec4f) -> vec4f {
  let radius = log(max(length(p), law.x) / law.x) / law.y - 0.5;
  let e = birth_eight(vec3f(radius, 0.0, fract(atan2(p.y, p.x) / 6.2831853) * n.z - 0.5), n);
  let wide = u32(n.z);
  let base = bitcast<u32>(volume_store[row + 4u].w);
  let first = u32(n.y) * u32(n.x) * wide;
  return mix(mix(birth_cell(base, first + e.i.x * wide + e.i.z), birth_cell(base, first + e.i.x * wide + e.k.z), e.f.z),
    mix(birth_cell(base, first + e.k.x * wide + e.i.z), birth_cell(base, first + e.k.x * wide + e.k.z), e.f.z), e.f.x);
}
struct BirthMany { shone: vec3f, flux: vec3f }
fn birth_many(row: u32, r: f32, at: BirthAt) -> BirthMany {
  let size = volume_store[row + 14u];
  let n = size.xyz;
  let a = log(r / volume_store[row + 3u].x) / volume_store[row + 15u].w - 0.5;
  let e = birth_eight(vec3f(a, (at.height + 1.0) * 0.5 * n.y - 0.5, at.turn * n.z - 0.5), n);
  let base = bitcast<u32>(size.w);
  var log_shone = vec3f(0.0);
  var flux = vec3f(0.0);
  for (var k = 0u; k < 8u; k++) {
    let far = vec3<bool>((k & 1u) == 1u, (k & 2u) == 2u, (k & 4u) == 4u);
    let i = select(e.i, e.k, far);
    let w = select(1.0 - e.f, e.f, far);
    let cell = base + 2u * ((i.x * u32(n.y) + i.y) * u32(n.z) + i.z);
    log_shone += w.x * w.y * w.z * volume_store[cell].xyz;
    flux += w.x * w.y * w.z * volume_store[cell + 1u].xyz;
  }
  return BirthMany(exp(log_shone), flux);
}

// source: 5e7786bb6 birth-disc/march.wgsl and ./winds.ts
fn birth_wind(row: u32, p: vec3f, r: f32) -> vec3f {
  let up = abs(p.z);
  let off = (length(p.xy) / (up + BIRTH_WIND_FOOT) - BIRTH_WIND_LEAN) / BIRTH_WIND_WIDE;
  let far = r / BIRTH_WIND_ENDS;
  let hollow = select(0.0, exp(-0.5 * off * off - far * far * far) / (1.0 + pow(r / BIRTH_WIND_FADES, 2.4)), up >= BIRTH_WIND_LEAST && abs(off) <= 3.0);
  return volume_store[row + 16u].rgb * exp(-r / BIRTH_WIND_NEAR) + volume_store[row + 17u].rgb * hollow;
}

// source: ../../../../universe/births/grains.ts rimOf. OURS, its face stands for a ring of soft lights as wide as they are apart, each no smaller than the pixel that sees it; where the whole rim is less than a pixel, one of them
const BIRTH_RIM_LIGHTS: u32 = 24u;
fn birth_rim(rim: vec4f, from_star: vec3f, way: vec3f, nearest: f32) -> vec3f {
  let past = from_star + nearest * way;
  let pixel = 0.5 * nearest / compose_cfg.focalPx;
  let small = pixel > 2.0 * rim.w;
  let wide2 = pixel * pixel + rim.w * rim.w * select(0.0324, 0.5, small);
  if (dot(past, past) > pow(select(rim.w, 0.0, small) + 4.5 * sqrt(wide2), 2.0)) { return vec3f(0.0); }
  var sum = 0.0;
  if (small) { sum = exp(-0.5 * dot(past, past) / wide2); }
  else {
    for (var k = 0u; k < BIRTH_RIM_LIGHTS; k++) {
      let turn = f32(k) * 6.2831853 / f32(BIRTH_RIM_LIGHTS);
      let away = rim.w * vec3f(cos(turn), sin(turn), 0.0) - past;
      let along = dot(away, way);
      sum += exp(-0.5 * (dot(away, away) - along * along) / wide2);
    }
    sum /= f32(BIRTH_RIM_LIGHTS);
  }
  return rim.rgb * sum / (6.2831853 * wide2);
}

fn birth_go(slot: u32, primOff: u32, toM: f32, last: bool) -> VolumePart {
  let row = birth_rows_at(primOff);
  let law = volume_store[row + 3u];
  let au = volume_store[row + 12u].z;
  let small = mat3x3f(volume_store[row + 5u].xyz, volume_store[row + 6u].xyz, volume_store[row + 7u].xyz);
  let abs_s = vec3f(small[0].x, small[1].x, small[2].x);
  let sca_s = vec3f(small[0].y, small[1].y, small[2].y);
  let g_s = vec3f(small[0].z, small[1].z, small[2].z);
  let abs_m = vec3f(volume_store[row + 5u].w, volume_store[row + 6u].w, volume_store[row + 7u].w);
  let medium = mat3x3f(volume_store[row + 8u].xyz, volume_store[row + 9u].xyz, volume_store[row + 10u].xyz);
  let sca_m = vec3f(medium[0].x, medium[1].x, medium[2].x);
  let g_m = vec3f(medium[0].y, medium[1].y, medium[2].y);
  let warm = vec3f(medium[0].z, medium[1].z, medium[2].z);
  let star = volume_store[row + 11u];
  let lit = volume_store[row + 14u].x > 0.0;
  let visible = volume_store[row + 12u].xy;
  let heat = volume_store[row + 13u];
  let sand = volume_store[row + 18u];
  let rim = volume_store[row + 20u];
  var ray = birth_rays[slot];
  let nearest = -dot(ray.from_star, ray.way);
  let to = min(toM / au, ray.end);
  var through = vec3f(1.0);
  var light = vec3f(0.0);
  var lines = vec3f(0.0);
  let blows = volume_store[row + 16u].w > 0.0;
  var reads = 0u;
  while (ray.at < to) {
    let r = length(ray.from_star + ray.at * ray.way) + 1e-6;
    let flat_ = abs(ray.from_star.z + ray.at * ray.way.z) / r;
    var ds = 0.8 * ray.grow * min(law.y, 0.04) * select(2.2, 1.0, flat_ < 0.55 && r < law.w) * max(r, 0.7 * law.x);
    if (blows) { ds = min(ds, 0.1 * (r + 1.0)); }
    if (ray.at < 80.0) { ds = min(ds, 0.02 + 0.022 * ray.at); }
    // source: OURS, a ray that has spent three quarters of its steps goes on in longer ones, so that no dust behind is lost. From the first step on it would stride over the bright middle of a disc
    if (f32(ray.reads) > 0.75 * BIRTH_STEPS) { ds = max(ds, (ray.end - ray.at) / max(BIRTH_STEPS - f32(ray.reads), 1.0)); }
    ds = min(ray_step(ray.at, ds, 0.0), max(to - ray.at, RAY_LEAST_SHARE * abs(ray.at)));
    let p = ray.from_star + (ray.at + ds * fract(ray.seed + f32(ray.reads) * 0.61803399)) * ray.way;
    ray.at += ds;
    ray.reads += 1u;
    birth_steps += 1u;
    if (rim.w > 0.0 && ray.at > nearest && ray.at - ds <= nearest) { light += through * birth_rim(rim, ray.from_star, ray.way, nearest); }
    let away = length(p) + 1e-6;
    if (away < law.x) { continue; }
    if (blows) { lines += through * birth_wind(row, p, away) * ds; }
    if (away > volume_store[row + 12u].w) { continue; }
    let level = length(p.xy) + 1e-9;
    let at = BirthAt(log(away / law.x) / law.y, crowded_row(asin(clamp(p.z / away, -1.0, 1.0)) / 1.5707963), fract(atan2(p.y, p.x) / 6.2831853));
    let held = birth_grid(row, at);
    let ks = held.x * sca_s;
    let km = held.y * sca_m;
    let grains = held.x * abs_s + held.y * abs_m;
    var sheet = vec3f(0.0);
    if (sand.w > 0.0) { sheet = sand.rgb * birth_sheet(row, ray.from_star, ray.way, ray.at - ds, ds); }
    let kt = ks + km + grains + sheet;
    let depth = kt * ds;
    let most = max(depth.x, max(depth.y, depth.z));
    if (most < heat.w / 3e4) { ray.grow = min(ray.grow * 1.3, BIRTH_GROWS); continue; }
    reads += 1u;
    let mu = -dot(p, ray.way) / away;
    let direct = star.xyz / (away * away) * exp(-min(held.z * (abs_s + sca_s) + held.w * (abs_m + sca_m), vec3f(80.0)));
    var sent = direct * 12.566371 * (ks * phase_hg3(vec3f(mu), g_s) + km * phase_hg3(vec3f(mu), g_m));
    if (lit) {
      let many = birth_many(row, away, at);
      let flux = length(many.flux) + 1e-30;
      let lean = min(flux, 0.95);
      let et = -((p.x * ray.way.x + p.y * ray.way.y) * p.z / (level * away) - level / away * ray.way.z);
      let ef = -(p.x * ray.way.y - p.y * ray.way.x) / level;
      let ca = vec3f(dot(vec3f(mu, et, ef), many.flux) / flux);
      sent += star.xyz * many.shone * 157.91367 * (ks * phase_hg3(ca, g_s * lean) + km * phase_hg3(ca, g_m * lean));
    }
    if (star.w > 0.0) {
      let tau = visible.x * held.z + visible.y * held.w;
      let skin = pow(heat.x * pow(away, -0.42), 4.0);
      let middle = pow(heat.y * pow(away, -0.41), 4.0);
      let kelvin = pow(skin * exp(-min(tau * 0.6, 60.0)) + middle * (0.55 + 0.45 * exp(-min(tau * 0.02, 50.0))) + pow(heat.z, 4.0), 0.25);
      sent += grains * radiation_ratio(warm / volume_store[row + 8u].w, warm / kelvin);
      if (sand.w > 0.0) { sent += sheet * volume_store[row + 19u].rgb * radiation_ratio(warm / volume_store[row + 8u].w, warm / pow(middle + pow(heat.z, 4.0), 0.25)); }
    }
    let taken = select(depth, 1.0 - exp(-depth), depth > vec3f(1e-3));
    light += through * sent * select(vec3f(1.0), taken / max(depth, vec3f(1e-30)), depth > vec3f(1e-3)) * ds;
    through *= 1.0 - taken;
    ray.grow = select(max(ray.grow * 0.6, 1.0), min(ray.grow * 1.3, BIRTH_GROWS), most < heat.w);
    ray.through *= 1.0 - taken;
    if (max(ray.through.x, max(ray.through.y, ray.through.z)) < 3e-3) { ray.at = ray.end; through = vec3f(0.0); }
  }
  birth_rays[slot] = ray;
  return VolumePart(light * volume_store[row + 15u].rgb + lines, through, reads);
}
