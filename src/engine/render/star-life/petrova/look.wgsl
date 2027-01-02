// #import ../../shaders/srgb.wgsl
// #import ../../light/sky/hash.wgsl
// #import ./hue.wgsl
// #import ../../shaders/spread.wgsl
// source: cloud/star-life petrova-look.wgsl (stars-look/develop.py glare and film; glow2.py pink-red filter look).
struct Petrova {
  right: vec4f,
  up: vec4f,
  ahead: vec4f,
  world: vec4f,
  sunward: vec4f,
  star: vec4f,
  heat: vec4f,
  size: vec4f,
  glare: array<vec4f, 3>,
  glow: array<vec4f, 3>,
  colour: vec4f,
  halo: vec4f,
  cold: vec4f,
  cloth: vec4f,
  layer: vec4f,
  over: vec4f,
  many: vec4f,
  cloth_glow: array<vec4f, 3>,
  cloud: array<vec4f, 3>,
  spark_glow: vec4f,
}

@group(0) @binding(0) var<uniform> v: Petrova;
@group(0) @binding(1) var seen: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> bins: array<atomic<u32>, 1537>;
@group(0) @binding(3) var into: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var coarse: texture_2d<f32>;
@group(0) @binding(5) var even: sampler;
@group(0) @binding(6) var veiled: texture_storage_2d<rgba16float, write>;
@group(0) @binding(7) var<storage, read> metered: array<u32, 1537>;
@group(0) @binding(8) var veil: texture_2d<f32>;
@group(0) @binding(9) var veils: texture_2d<f32>;
@group(0) @binding(10) var sparks: texture_2d<f32>;

const METER_LOW = -20.0;
const METER_FINE = 12.8;
// source: OURS, beside the count of each bin stand the sums of the places of its light in it and of their squares
const METER_ALL = 512u;
const METER_SUMS = 513u;
const METER_SQUARES = 1025u;
// source: OURS, 127 steps for each of the 33 million pixels of an 8K picture fill a word and no more
const METER_STEPS = 127.0;
const FILM_FOOT = 0.0039802258;
const FILM_HEAD = 0.9559580494;
const FILM_BEND = 1.9744829244;
const FILM_MIX_R = vec3f(0.90, 0.08, 0.02);
const FILM_MIX_G = vec3f(0.075, 0.86, 0.065);
const FILM_MIX_B = vec3f(0.030, 0.095, 0.875);
const FILM_UNMIX_R = vec3f(1.14268032, -0.12269786, -0.01998246);
const FILM_UNMIX_G = vec3f(-0.11467019, 1.2179129, -0.10324272);
const FILM_UNMIX_B = vec3f(-0.03140993, -0.15045128, 1.18186121);
const TO_LINE = vec3f(-0.66337523, 0.42274398, 1.32934026);
const TO_HEAT = vec3f(2.29798161, 0.14701263, -1.80569867);

fn petrova_way(at: vec2f) -> vec3f {
  let p = at - 0.5 * v.size.xy;
  return normalize(v.ahead.xyz + (p.x * v.right.xyz - p.y * v.up.xyz) / v.right.w);
}

fn petrova_meets(d: vec3f, ball: vec4f) -> vec2f {
  let b = dot(d, ball.xyz);
  let off = ball.xyz - d * b;
  return vec2f(ball.w * ball.w - dot(off, off), b);
}

fn petrova_scene_sample(atPx: vec2f, drawn: vec4f, veilLight: f32) -> vec3f {
  var lineVal = drawn.x + veilLight;
  let d = petrova_way(atPx);
  let w = petrova_meets(d, v.world);
  let lineOnly = v.over.x > 0.5;
  if (w.x > 0.0 && w.y > 0.0) {
    let n = (d * (w.y - sqrt(w.x)) - v.world.xyz) / v.world.w;
    let f = smoothstep(0.2, 0.95, dot(n, v.sunward.xyz));
    if (v.sunward.w > 0.5) { lineVal = 0.0; }
    let worldHeat = select(v.heat.y * (0.6 - 0.4 * dot(n, d)) * (1.0 - f) + f * v.heat.z, 0.0, lineOnly);
    return vec3f(lineVal, worldHeat, 1.0);
  }
  let s = petrova_meets(d, v.star);
  let starOrSky = select(drawn.z / v.heat.w, v.heat.x, s.x > 0.0 && s.y > 0.0);
  return vec3f(lineVal, select(starOrSky, 0.0, lineOnly), 0.0);
}

fn petrova_scene(p: vec2u) -> vec3f {
  let drawn = textureLoad(seen, min(p, vec2u(v.size.xy) - 1u), 0);
  let veilLight = textureSampleLevel(veils, even, (vec2f(p) + 0.5) / v.size.xy, 0.0).x;
  return petrova_scene_sample(vec2f(p) + 0.5, drawn, veilLight);
}

fn petrova_halvings() -> u32 { return spread_halvings(v.size.x * v.size.y, METER_STEPS); }

fn petrova_count(run: vec4u, halvings: u32) {
  if (run.y == 0u) { return; }
  atomicAdd(&bins[run.x], run.y);
  atomicAdd(&bins[METER_SUMS + run.x], run.z);
  atomicAdd(&bins[METER_SQUARES + run.x], spread_halved(run.w, halvings));
  atomicAdd(&bins[METER_ALL], run.y);
}

fn petrova_metered(run: vec4u, light: f32, halvings: u32) -> vec4u {
  let place = clamp((log2(max(light, 1e-9)) - METER_LOW) * METER_FINE, 0.0, 512.0);
  let bin = min(u32(place), 511u);
  let step = u32(round(METER_STEPS * (place - f32(bin))));
  let one = vec4u(bin, 1u, step, step * step);
  if (bin == run.x) { return vec4u(bin, run.yzw + one.yzw); }
  petrova_count(run, halvings);
  return one;
}

@compute @workgroup_size(8, 8)
fn petrova_first(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(into))) { return; }
  var acc = vec2f(0.0);
  let halvings = petrova_halvings();
  var run = vec4u(0u);
  for (var k = 0u; k < 4u; k++) {
    let p = 2u * id.xy + vec2u(k & 1u, k >> 1u);
    if (any(p >= vec2u(v.size.xy))) { continue; }
    let s = petrova_scene(p);
    acc += 0.25 * s.xy;
    if (s.z < 0.5) { run = petrova_metered(run, s.x, halvings); }
  }
  petrova_count(run, halvings);
  textureStore(into, id.xy, vec4f(acc, 0.0, 0.0));
}

@compute @workgroup_size(8, 8)
fn petrova_half(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(into);
  if (any(id.xy >= size)) { return; }
  let at = (vec2f(id.xy) + 0.5) / vec2f(size);
  let off = 0.75 / vec2f(textureDimensions(coarse));
  var acc = vec4f(0.0);
  for (var k = 0u; k < 4u; k++) {
    acc += 0.25 * textureSampleLevel(coarse, even, at + off * (vec2f(f32(k & 1u), f32(k >> 1u)) * 2.0 - 1.0), 0.0);
  }
  textureStore(into, id.xy, acc);
}

fn petrova_exposure(share: f32, key: f32, least: f32) -> f32 {
  let most = f32(metered[METER_ALL]) * share;
  if (most < 1.0) { return key / least; }
  var sum = 0.0;
  for (var i = 511; i >= 0; i--) {
    let n = f32(metered[i]);
    if (sum + n >= most) {
      let square = f32(metered[METER_SQUARES + u32(i)]) * exp2(f32(petrova_halvings())) / max(n, 1.0);
      let place = spread_place(f32(metered[METER_SUMS + u32(i)]) / max(n, 1.0), square, 1.0 - (most - sum) / max(n, 1.0), METER_STEPS);
      return key / max(exp2(METER_LOW + (f32(i) + place) / METER_FINE), least);
    }
    sum += n;
  }
  return key / least;
}

fn petrova_exposed() -> vec2f {
  return vec2f(petrova_exposure(v.size.z, v.size.w, 0.25), petrova_exposure(v.cloth.z, v.cloth.y, 1e-4));
}

fn petrova_layered(x: f32) -> f32 {
  let y = max(min(x, v.cloth.w) - v.layer.x, 0.0);
  return y * y / (y + v.layer.y) * v.over.w;
}

fn petrova_sparked(p: vec2f) -> f32 {
  return min(textureSampleLevel(sparks, even, p / v.size.xy, 0.0).x, v.many.w);
}

fn petrova_level(at: vec2f, l: f32, dark: bool) -> vec4f {
  let size = vec2f(textureDimensions(coarse, i32(l)));
  let p = at * size - 0.5;
  let i = floor(p);
  let f = p - i;
  let g = 1.0 - f;
  let a = g * g * g / 6.0;
  let d = f * f * f / 6.0;
  let b = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
  let c = 1.0 - a - b - d;
  let lo = a + b;
  let hi = c + d;
  let x0 = (i - 0.5 + b / lo) / size;
  let x1 = (i + 1.5 + d / hi) / size;
  var acc = vec4f(0.0);
  for (var k = 0u; k < 4u; k++) {
    let pick = vec2<bool>((k & 1u) == 1u, k >= 2u);
    let t = select(x0, x1, pick);
    let w = select(lo, hi, pick);
    if (dark && (any(t < vec2f(0.0)) || any(t > vec2f(1.0)))) { continue; }
    acc += w.x * w.y * textureSampleLevel(coarse, even, t, l);
  }
  return acc;
}

fn petrova_film(x: vec3f) -> vec3f {
  let mixed = max(vec3f(dot(x, FILM_MIX_R), dot(x, FILM_MIX_G), dot(x, FILM_MIX_B)), vec3f(1e-9));
  let t = clamp((log2(mixed / 0.18) + 8.5) / 14.0, vec3f(0.0), vec3f(1.0));
  let d = (1.0 / (1.0 + exp(-8.6 * (t - 0.6421428571))) - FILM_FOOT) / (FILM_HEAD - FILM_FOOT);
  let bent = pow(max(d, vec3f(0.0)), vec3f(FILM_BEND));
  let g = clamp(vec3f(dot(bent, FILM_UNMIX_R), dot(bent, FILM_UNMIX_G), dot(bent, FILM_UNMIX_B)), vec3f(0.0), vec3f(1.0));
  return linear_to_srgb(g);
}

fn petrova_apart(lineVal: f32, heatVal: f32) -> vec2f {
  let f = petrova_film(heatVal * vec3f(1.0, 0.47, 0.16) + lineVal * vec3f(0.46, 0.86, 1.0));
  let x = clamp(dot(f, TO_LINE), 0.0, 1.3);
  let y = clamp(dot(f, TO_HEAT), 0.0, 1.3);
  let s = min(x, 1.0);
  return vec2f(pow(x, 2.2) * (1.0 + 1.3 * s * s * s), pow(y, 2.2));
}

fn petrova_developed_sample(s: vec2f, spread: vec2f, ev: f32) -> vec2f {
  let scaled = s * vec2f(ev, v.heat.w);
  return petrova_apart(v.ahead.w * scaled.x + spread.x * ev, v.ahead.w * scaled.y + spread.y * v.heat.w);
}

@compute @workgroup_size(8, 8)
fn petrova_light(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(into);
  if (any(id.xy >= size)) { return; }
  let at = (vec2f(id.xy) + 0.5) / vec2f(size);
  var spread = vec2f(0.0);
  for (var l = 0u; l < u32(v.up.w); l++) {
    spread += v.glare[l >> 2u][l & 3u] * petrova_level(at, f32(l), true).xy;
  }
  let ev = petrova_exposed();
  var acc = vec3f(0.0);
  var shone = 0.0;
  for (var k = 0u; k < 4u; k++) {
    let p = min(2u * id.xy + vec2u(k & 1u, k >> 1u), vec2u(v.size.xy) - 1u);
    let s = petrova_scene(p);
    acc += 0.25 * vec3f(petrova_developed_sample(s.xy, spread, ev.x), petrova_layered(s.x * ev.y));
    shone += 0.25 * petrova_sparked(vec2f(p) + 0.5);
  }
  textureStore(into, id.xy, vec4f(acc, shone));
  textureStore(veiled, id.xy, vec4f(spread, 0.0, 0.0));
}

@vertex
fn petrova_full(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, 1.0 - f32(i & 2u) * 2.0, 0.999, 1.0);
}

fn petrova_grain(p: vec2u) -> f32 {
  return normal_pair(pcg3d_sky(p.x, p.y, 0u)).x;
}

fn petrova_hue(m: f32) -> vec3f {
  return petrova_hue_rgb(m, v.colour.xy, v.halo.xy, v.halo.z);
}

fn petrova_tone_pixel(p: vec2u, here: vec2f, glowLine: f32, clothRaw: f32, clothMip0: f32, clothGlow: f32, cloudGlow: f32, sparkRaw: f32, sparkHalo: f32) -> vec3f {
  var m = v.colour.z * here.x + v.halo.w * glowLine;
  if (v.cloth.x > 0.0) {
    let body = mix(clothRaw, clothMip0, 0.45) + cloudGlow + v.spark_glow.w;
    let y = 0.8 * body + v.layer.z * (clothGlow + 0.9 * (cloudGlow + v.spark_glow.w)) + sparkRaw + sparkHalo;
    m = mix(m, v.layer.w / v.colour.w * y, v.cloth.x);
  }
  let c = petrova_hue(m) + here.y * v.cold.rgb;
  return clamp(pow(clamp(1.0 - exp(-v.colour.w * c), vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2)) + v.cold.w * petrova_grain(p), vec3f(0.0), vec3f(1.0));
}

@fragment
fn petrova_picture(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let at = pos.xy / v.size.xy;
  let ev = petrova_exposed();
  let px = vec2u(pos.xy);
  let s = petrova_scene(px);
  let here = petrova_developed_sample(s.xy, textureSampleLevel(veil, even, at, 0.0).xy, ev.x);
  var g = 0.0;
  for (var l = 0u; l < u32(v.up.w); l++) {
    let w = v.glow[l >> 2u][l & 3u];
    if (w > 0.0) { g += w * petrova_level(at, f32(l), false).x; }
  }
  var h = 0.0;
  var cloudGlow = 0.0;
  var starHalo = 0.0;
  var clothMip0 = 0.0;
  if (v.cloth.x > 0.0) {
    for (var l = 0u; l < u32(v.up.w); l++) {
      let w = v.cloth_glow[l >> 2u][l & 3u];
      let c2 = v.cloud[l >> 2u][l & 3u];
      let e = select(0.0, v.spark_glow[min(l, 2u)], l < 3u);
      if (w + c2 + e > 0.0) {
        let t = petrova_level(at, f32(l), false);
        h += w * t.z;
        cloudGlow += c2 * t.z;
        starHalo += e * t.w;
      }
    }
    clothMip0 = textureSampleLevel(coarse, even, at, 0.0).z;
  }
  let rgb = petrova_tone_pixel(px, here, g, petrova_layered(s.x * ev.y), clothMip0, h, cloudGlow, petrova_sparked(pos.xy), starHalo);
  return vec4f(rgb, 1.0);
}
