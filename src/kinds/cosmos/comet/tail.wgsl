// #import ../../../core/math/integration/ray-step.wgsl
// #import ../../../core/math/geometry/crowded.wgsl
// #import ../../../core/physics/light/emission/ratio.wgsl
const TAIL_STEPS: f32 = 480.0;
// source: OURS, a ray is a fifth as thick as the tail at the head, opens by a three-hundredth of its way and waves by a three-hundredth of it
const TAIL_RAY_HEAD: f32 = 0.2;
const TAIL_RAY_OPENS: f32 = 0.0033;
const TAIL_RAY_WAVES: f32 = 0.0035;

struct TailRay { eye: vec3f, way: vec3f, at: f32, end: f32, seed: f32, reads: u32 }
var<private> tail_rays: array<TailRay, CUSTOM_VOLS>;
var<private> tail_steps: u32;
fn tail_begin() { tail_steps = 0u; }
fn tail_reading(reading: u32) -> u32 { return select(0u, tail_steps, reading == 2u); }
fn tail_rows_at(primOff: u32) -> u32 { return bitcast<vec4u>(prim_data[primOff + 3u]).w; }

fn tail_span(slot: u32, primOff: u32, frameRay: vec3f, eyeF: vec3f, opaqueM: f32, seed: f32) -> vec2f {
  let row = tail_rows_at(primOff);
  let x = volume_store[row];
  let y = volume_store[row + 1u];
  let z = volume_store[row + 2u];
  let rel = (eyeF - vec3f(x.w, y.w, z.w)) * prim_data[primOff + 1u].x;
  let q = vec3f(dot(rel, x.xyz), dot(rel, y.xyz), dot(rel, z.xyz));
  let way = vec3f(dot(frameRay, x.xyz), dot(frameRay, y.xyz), dot(frameRay, z.xyz));
  let reach = volume_store[row + 3u].z;
  let b = dot(q, way);
  let past = q - b * way;
  let half2 = reach * reach - dot(past, past);
  if (half2 <= 0.0) { return vec2f(1.0, 0.0); }
  let near = max(-b - sqrt(half2), 1.0);
  let end = min(-b + sqrt(half2), opaqueM);
  if (!(end > near)) { return vec2f(1.0, 0.0); }
  tail_rays[slot] = TailRay(q, way, near, end, seed, 0u);
  return vec2f(near, end);
}

// source: Schleicher, Millis & Birch 1998 up to 42 degrees and Marcus 2007 beyond, joined there as by asteroid.lowell.edu/comet/dustphase/details; one where the star stands behind the eye
fn tail_marcus(behind: f32) -> f32 {
  return 0.95 * pow(1.81 / (1.81 + 1.8 * behind), 1.5) + 0.05 * pow(1.36 / (1.36 - 1.2 * behind), 1.5);
}
fn tail_phase(behind: f32) -> f32 {
  let deg = degrees(acos(clamp(behind, -1.0, 1.0)));
  let joined = tail_marcus(0.7431448) / pow(10.0, -0.01807 * 42.0 + 0.000177 * 1764.0);
  return select(tail_marcus(behind) / joined, pow(10.0, deg * (-0.01807 + 0.000177 * deg)), deg <= 42.0);
}

struct TailDust { per_m: f32, falls: f32 }
fn tail_dust(row: u32, p: vec3f, r: f32) -> TailDust {
  let grid = volume_store[row + 4u];
  let base = bitcast<u32>(grid.w);
  let least = volume_store[row + 3u].x;
  let a = clamp(log(max(r, least) / least) / volume_store[row + 3u].y - 0.5, 0.0, grid.x - 1.001);
  let b = (crowded_row(atan2(p.y, p.x) / 3.14159265) * 0.5 + 0.5) * grid.y - 0.5;
  let i = u32(a);
  let n = u32(grid.y);
  let j = u32(floor(b) + grid.y) % n;
  let k = (j + 1u) % n;
  let u = a - f32(i);
  let v = b - floor(b);
  var held = vec2f(0.0);
  for (var c = 0u; c < 4u; c++) {
    let cell = (i + (c & 1u)) * n + select(j, k, c > 1u);
    let pair = volume_store[base + (cell >> 1u)];
    held += select(1.0 - u, u, (c & 1u) == 1u) * select(1.0 - v, v, c > 1u) * select(pair.xy, pair.zw, (cell & 1u) == 1u);
  }
  let falls = exp(held.y) - 1.0;
  // source: Haser 1957, dust goes straight out nearer than the first cell
  let in_plane = held.x + 2.0 * log(max(least / r, 1.0));
  return TailDust(select(exp(in_plane - falls * (1.0 - length(p.xy) / r)), 0.0, held.x < -150.0), falls);
}

// source: Haser 1957 for the gas; each ion is carried straight down the wind from where the sun made it, so that those a way off the axis are as the gas seen along it, 1/way, and the cometopause keeps the middle open
// source: ./rows.ts for the speed, the width and how the tail opens
fn tail_ions(row: u32, p: vec3f) -> f32 {
  let axis = volume_store[row + 8u];
  let made = volume_store[row + 9u].w;
  let speeds = volume_store[row + 10u];
  let down = dot(p, axis.xyz);
  let off = p - down * axis.xyz;
  let aside = length(off);
  let edge = axis.w + speeds.w * max(down, 0.0);
  let wide = sqrt(aside * aside + edge * edge);
  let speed = min(sqrt(speeds.x * speeds.x + 2.0 * speeds.y * length(p)), speeds.z);
  return exp(-length(vec2f(aside, min(down, 0.0))) / (made + edge)) / (6.2831853 * (made + 2.0 * edge) * wide) * (0.5 + atan2(down, wide) / 3.14159265) / speed;
}

// source: ../../../makers/cosmos/small-bodies/tails/rays.ts; a thin straight ray has its light where the eye's ray passes it nearest, as the column of a normal spread, so that it needs no steps
fn tail_rays_seen(row: u32, eye: vec3f, way: vec3f, begin: f32, end: f32) -> f32 {
  let speeds = volume_store[row + 10u];
  let star_m = volume_store[row + 3u].w;
  let thick = TAIL_RAY_HEAD * volume_store[row + 8u].w;
  var all = 0.0;
  for (var k = 0u; k < TAIL_RAYS; k++) {
    let ray = volume_store[row + 15u + 2u * k];
    let side = volume_store[row + 16u + 2u * k];
    let lean = dot(way, ray.xyz);
    let sin2 = max(1.0 - lean * lean, 4e-4);
    let s = (dot(ray.xyz, eye) - lean * dot(way, eye)) / sin2;
    let t = lean * s - dot(way, eye);
    let reach = length(side.xyz);
    if (ray.w <= 0.0 || s <= 0.0 || s > 3.0 * reach || t < begin || t >= end) { continue; }
    let normal = cross(way, ray.xyz) / sqrt(sin2);
    let off = dot(eye, normal) - TAIL_RAY_WAVES * s * sin(6.2831853 * s / TAIL_WAVE_M - side.w) * dot(side.xyz, normal) / reach;
    let wide = thick + TAIL_RAY_OPENS * s;
    let speed = min(sqrt(speeds.x * speeds.x + 2.0 * speeds.y * s), speeds.z);
    let nearer = star_m / length(s * ray.xyz + vec3f(star_m, 0.0, 0.0));
    all += nearer * nearer * ray.w * exp(-s * s / (reach * reach) - 0.5 * off * off / (wide * wide)) / (2.5066283 * wide * sqrt(sin2) * speed);
  }
  return all;
}

// source: Haser 1957, radicals set free from what the nucleus gives and broken up on their way out
fn tail_gas(row: u32, r: f32) -> vec3f {
  let lives = volume_store[row + 14u].xyz;
  var all = vec3f(0.0);
  for (var k = 0u; k < 3u; k++) {
    let born = volume_store[row + 11u + k];
    all += born.rgb * (lives[k] / (lives[k] - born.w)) * (exp(-r / lives[k]) - exp(-r / born.w));
  }
  return all / (r * r);
}

fn tail_go(slot: u32, primOff: u32, toM: f32, last: bool) -> VolumePart {
  let row = tail_rows_at(primOff);
  let star_m = volume_store[row + 3u].w;
  let lit = volume_store[row + 5u];
  let warm = volume_store[row + 6u];
  let heat = volume_store[row + 7u].rgb;
  let axis = volume_store[row + 8u];
  let ions = volume_store[row + 9u].rgb;
  let gas_end = 8.0 * max(volume_store[row + 14u].x, max(volume_store[row + 14u].y, volume_store[row + 14u].z));
  let made = volume_store[row + 9u].w;
  let has_ions = any(ions > vec3f(0.0));
  var ray = tail_rays[slot];
  let to = min(toM, ray.end);
  var through = 1.0;
  var light = vec3f(0.0);
  var reads = 0u;
  if (has_ions && to > ray.at) { light += ions * tail_rays_seen(row, ray.eye, ray.way, ray.at, to); }
  while (ray.at < to) {
    let here = ray.eye + ray.at * ray.way;
    let r = length(here) + 1.0;
    let held = tail_dust(row, here, r);
    // source: OURS, a third of the thickness of the tail where a ray crosses it, half the way to it beside it, and a tenth of the way to the head at most
    let thin = max(0.35 * r / sqrt(1.0 + held.falls), 0.5 * abs(here.z)) / max(abs(ray.way.z), 0.06);
    var ds = min(0.1 * r, thin);
    if (has_ions) {
      let along = dot(here, axis.xyz);
      let off = length(here - along * axis.xyz);
      let lean = sqrt(max(1.0 - dot(ray.way, axis.xyz) * dot(ray.way, axis.xyz), 0.0));
      if (along > -made) { ds = min(ds, max(0.5 * (axis.w + volume_store[row + 10u].w * max(along, 0.0)), 0.4 * off) / max(lean, 0.06)); }
    }
    // source: OURS, a ray that lies in the plane of a tail for long goes on in steps that double
    ds *= exp2(max(f32(ray.reads) - TAIL_STEPS, 0.0) / 24.0);
    ds = min(ray_step(ray.at, ds, 0.0), max(to - ray.at, RAY_LEAST_SHARE * abs(ray.at)));
    let p = ray.eye + (ray.at + ds * fract(ray.seed + f32(ray.reads) * 0.61803399)) * ray.way;
    ray.at += ds;
    ray.reads += 1u;
    tail_steps += 1u;
    let away = length(p) + 1.0;
    let dust = tail_dust(row, p, away).per_m;
    let from_star = p + vec3f(star_m, 0.0, 0.0);
    let star_r = length(from_star);
    let nearer = star_m / star_r;
    var sent = lit.rgb * (nearer * nearer * tail_phase(dot(from_star, ray.way) / star_r) * dust);
    if (lit.w > 0.0) { sent += heat * radiation_ratio(warm.xyz / warm.w, warm.xyz / (warm.w * sqrt(nearer))) * dust; }
    if (has_ions) { sent += ions * ((1.0 - TAIL_IN_RAYS) * nearer * nearer * tail_ions(row, p)); }
    if (away < gas_end) { sent += tail_gas(row, away); }
    let depth = dust * ds;
    if (depth > 1e-9) { reads += 1u; }
    light += through * sent * ds * select(1.0, (1.0 - exp(-depth)) / max(depth, 1e-30), depth > 1e-3);
    through *= exp(-depth);
  }
  tail_rays[slot] = ray;
  return VolumePart(light, vec3f(through), reads);
}
