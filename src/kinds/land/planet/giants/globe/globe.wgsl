// source: e0d9805e3 kinds/planet/living/shaders/giant.wgsl, itself globe.py and scene.py of cloud/ringed-giants and beyond.py of cloud/planet-giants; the laws and numbers are kept
const GAS_PI: f32 = 3.14159265;

struct GasHit { over: f32, cover: f32, far: f32, at: vec3f, normal: vec3f, eye: vec3f, foot: f32, reached: bool }
var<private> gasHits: array<GasHit, CUSTOM_VOLS>;
var<private> gasSteps: u32;

const GAS_AIR_REACH: f32 = 12.0;
fn gas_row(first: u32, row: u32) -> vec4f { return volume_store[first + row]; }
fn gas_begin() { gasSteps = 0u; }
fn gas_reading(reading: u32) -> u32 { return select(0u, gasSteps, reading == 2u); }

// source: OURS, the ray's way past the middle keeps its digits from any distance
fn gas_span(slot: u32, primOff: u32, frameRay: vec3f, eyeF: vec3f, opaqueM: f32, seed: f32) -> vec2f {
  gasHits[slot].reached = false;
  let radiusM = prim_data[primOff + 2u].x;
  let inv = prim_data[primOff + 2u].y;
  let unitM = prim_data[primOff + 1u].x;
  let k = pic_len(eyeF) * unitM / radiusM;
  let eye = eyeF * unitM / radiusM;
  let past = cross(eye, frameRay);
  let c = vec3f(past.xy * inv, past.z);
  let w = vec3f(frameRay.xy, frameRay.z * inv);
  let ww = dot(w, w);
  let off = length(c) / sqrt(ww);
  let wider = length(vec3f(c.xy * inv, c.z)) / max(length(c), 1e-12);
  let foot = k / compose_cfg.focalPx;
  let size = foot * wider / sqrt(ww);
  let cover = clamp(0.5 + (1.0 - off) / size, 0.0, 1.0);
  let over = max(off - 1.0, 0.0);
  if (cover <= 0.0 && over > GAS_AIR_REACH * prim_data[primOff + 2u].w) { return vec2f(1.0, 0.0); }
  let inner = max(min(off, 1.0 - 0.5 * cover * size), 0.0);
  let halfWay = sqrt(max(1.0 - inner * inner, 0.0) / ww);
  let t = -dot(vec3f(eye.xy, eye.z * inv), w) / ww - halfWay;
  let farM = t * radiusM;
  if (t <= 0.0 || farM >= opaqueM) { return vec2f(1.0, 0.0); }
  let s = cross(w, c) / ww * (inner / max(off, 1e-9)) - halfWay * w;
  gasHits[slot] = GasHit(over, cover, farM, vec3f(s.xy, s.z / inv), normalize(vec3f(s.xy, s.z * inv)), -frameRay, t / compose_cfg.focalPx, false);
  return vec2f(farM, farM * (1.0 + 4.0 * RAY_LEAST_SHARE));
}

fn gas_texel(map: u32, at: u32) -> vec4f {
  let word = bitcast<u32>(volume_store[map + (at >> 2u)][at & 3u]);
  return vec4f(vec3f(unpack4x8unorm(word).xyz), f32(word >> 24u) / 126.0);
}
fn gas_level(map: u32, info: u32, layer: u32, uv: vec2f, level: u32) -> vec4f {
  let held = bitcast<vec4u>(gas_row(info, 7u + (level >> 2u)))[level & 3u];
  let rows = u32(gas_row(info, 1u).x) >> level;
  let wide = 2u * rows;
  let at = uv * vec2f(f32(wide), f32(rows)) - 0.5;
  let low = floor(at);
  let part = at - low;
  let x0 = u32(i32(low.x) + i32(wide)) % wide;
  let x1 = (x0 + 1u) % wide;
  let y0 = u32(clamp(low.y, 0.0, f32(rows - 1u)));
  let y1 = u32(clamp(low.y + 1.0, 0.0, f32(rows - 1u)));
  let first = held + layer * wide * rows;
  return mix(mix(gas_texel(map, first + y0 * wide + x0), gas_texel(map, first + y0 * wide + x1), part.x),
    mix(gas_texel(map, first + y1 * wide + x0), gas_texel(map, first + y1 * wide + x1), part.x), part.y);
}
fn gas_map(map: u32, info: u32, n: vec3f, layer: u32, level: f32) -> vec4f {
  let turned = fract(atan2(n.y, n.x) / (2.0 * GAS_PI) + gas_row(info, 0u).x);
  let uv = vec2f(turned, asin(clamp(n.z, -1.0, 1.0)) / GAS_PI + 0.5);
  let sizes = gas_row(info, 2u);
  let at = clamp(level, sizes.z, sizes.y - 1.0);
  let low = u32(at);
  let one = gas_level(map, info, layer, uv, low);
  if (fract(at) <= 0.0) { return one; }
  return mix(one, gas_level(map, info, layer, uv, low + 1u), fract(at));
}

struct GasSeen { row: f32, part: f32, at: vec2f }
fn gas_between(m0: f32, m1: f32, between: f32) -> GasSeen {
  let ca = clamp(between, -1.0, 1.0);
  let u = (m0 - m1 * ca) / sqrt(max(1.0 - ca * ca, 1e-12));
  let v = sqrt(max(1.0 - u * u - m1 * m1, 0.0));
  let a = degrees(acos(ca));
  var phases = array<f32, 15>(0.0, 6.0, 16.0, 30.0, 48.0, 66.0, 84.0, 102.0, 120.0, 135.0, 150.0, 162.0, 171.0, 177.0, 180.0);
  var k = 0u;
  while (k < 13u && phases[k + 1u] < a) { k++; }
  return GasSeen(f32(k), (a - phases[k]) / (phases[k + 1u] - phases[k]), vec2f((asin(clamp(u, -1.0, 1.0)) / GAS_PI + 0.5) * 79.0, asin(min(v, 1.0)) / (0.5 * GAS_PI) * 31.0));
}
fn gas_lit_texel(light: u32, at: u32) -> vec3f {
  let pair = bitcast<vec4u>(volume_store[light + (at >> 1u)]);
  let words = select(pair.xy, pair.zw, (at & 1u) == 1u);
  return vec3f(unpack2x16float(words.x), unpack2x16float(words.y).x);
}
fn gas_tile(light: u32, columns: u32, column: f32, row: f32, f: vec2f) -> vec3f {
  let low = vec2u(f);
  let part = f - vec2f(low);
  let first = ((u32(row) * columns + u32(column)) * GAS_DOWN + low.y) * GAS_ACROSS + low.x;
  let right = min(low.x + 1u, GAS_ACROSS - 1u) - low.x;
  let down = (min(low.y + 1u, GAS_DOWN - 1u) - low.y) * GAS_ACROSS;
  return mix(mix(gas_lit_texel(light, first), gas_lit_texel(light, first + right), part.x),
    mix(gas_lit_texel(light, first + down), gas_lit_texel(light, first + down + right), part.x), part.y);
}
fn gas_column(light: u32, info: u32, s: GasSeen, cloud: f32, dye: f32) -> vec3f {
  let steps = gas_row(info, 1u);
  let columns = u32(gas_row(info, 2u).w);
  let i = min(floor(cloud), steps.y - 1.0);
  let j = min(floor(dye), steps.z - 1.0);
  let first = i * (steps.z + 1.0) + j;
  let next = first + steps.z + 1.0;
  let f = vec2f(cloud - i, dye - j);
  var seen = array<vec3f, 2>();
  for (var k = 0u; k < 2u; k++) {
    let row = s.row + f32(k);
    seen[k] = mix(mix(gas_tile(light, columns, first, row, s.at), gas_tile(light, columns, first + 1.0, row, s.at), f.y),
      mix(gas_tile(light, columns, next, row, s.at), gas_tile(light, columns, next + 1.0, row, s.at), f.y), f.x);
  }
  return mix(seen[0], seen[1], s.part);
}
fn gas_day(m0: f32) -> f32 { let x = m0 / 0.025; return 0.025 * (log(1.0 + exp(-abs(x))) + max(x, 0.0)); }
fn gas_heat(info: u32, kelvin: f32) -> vec3f {
  let ends = gas_row(info, 6u).xy;
  let k = clamp(kelvin, ends.x, ends.y);
  let at = ends.y * (k - ends.x) / (k * (ends.y - ends.x)) * 63.0;
  let row = min(u32(at), 62u);
  return exp(mix(gas_row(info, GAS_HEAT + row).xyz, gas_row(info, GAS_HEAT + row + 1u).xyz, at - f32(row)));
}

// source: Hapke's two streams, beyond.py `reflect`
fn gas_deep(w: f32, mu: f32, mu0: f32, law: f32) -> f32 {
  let g = sqrt(max(1.0 - w, 0.0));
  let m = max(mu, 1e-3);
  return 0.25 * w * mu0 / (mu0 + m) * (law - 1.0 + (1.0 + 2.0 * m) / (1.0 + 2.0 * m * g) * (1.0 + 2.0 * mu0) / (1.0 + 2.0 * mu0 * g));
}
fn gas_share(three: vec3f, l: u32) -> f32 {
  var places = array<f32, 8>(0.0, 0.26666667, 0.53333333, 0.8, 1.06666667, 1.33333333, 1.6, 1.93333333);
  let x = places[l];
  return select(mix(three.y, three.z, x - 1.0), mix(three.x, three.y, x), x < 1.0);
}
fn gas_both(info: u32, mu: f32, mu0: f32, clearLaw: f32, cover: f32) -> vec3f {
  var o = vec3f(0.0);
  for (var l = 0u; l < 8u; l++) {
    o += gas_row(info, GAS_SPECTRUM + l).xyz * (gas_deep(gas_share(gas_row(info, 3u).xyz, l), mu, mu0, 1.0) * cover
      + gas_deep(gas_share(gas_row(info, 4u).xyz, l), mu, mu0, clearLaw) * (1.0 - cover));
  }
  return o;
}

fn gas_far_light(info: u32, map: u32, rings: u32, hit: GasHit, m1: f32, level: f32) -> vec3f {
  let n = hit.normal;
  let v = hit.eye;
  let raw = gas_map(map, info, n, 0u, level);
  let gas = gas_row(info, 5u);
  let sand = gas_row(info, 6u);
  let law = gas_row(info, 4u).w;
  let lamps = u32(gas_row(info, 0u).w);
  let c = max(length(n.xy), 1e-6);
  let cloud = raw.x * 4.0 - 1.5;
  let noise = raw.y * 8.0 - 4.0;
  var hot = 0.0;
  if (lamps > 0u) {
    let s = gas_row(info, GAS_LAMPS).xyz;
    hot = c * cos(atan2((n.y * s.x - n.x * s.y) / max(length(s.xy), 1e-6), dot(n, s)) - gas.z);
  }
  let f = smoothstep(-0.15, 1.15, cloud - sand.w * smoothstep(-0.15, 0.55, hot + 0.10 * noise));
  let low = sqrt(max(m1, 0.0));
  var warm = gas_row(info, 3u).w;
  if (law > 1.5) { warm = (gas.x + (gas.y - gas.x) * pow(1.0 - f, 1.3) * (0.90 + 0.10 * low)) * (0.93 + 0.07 * low); }
  else if (gas.x > 0.0) {
    let night4 = gas.y * gas.y * gas.y * gas.y;
    let day4 = gas.x * gas.x * gas.x * gas.x;
    warm = pow(night4 + (day4 - night4) * pow(max(hot, 0.0), 1.3), 0.25) * (0.94 + 0.06 * low) * (1.0 + 0.025 * noise) + select(0.0, 330.0 * (1.0 - f) * smoothstep(0.0, 0.5, 0.3 - hot), hot < 0.3);
  }
  var o = gas_heat(info, warm);
  for (var i = 0u; i < lamps; i++) {
    let lamp = gas_row(info, GAS_LAMPS + 2u * i);
    let s = lamp.xyz;
    let x = dot(n, s) / sand.z;
    let m0 = sand.z * (log(1.0 + exp(-abs(x))) + max(x, 0.0));
    let back = dot(v, s);
    o += gas_row(info, GAS_LAMPS + 2u * i + 1u).xyz * gas_ringed(rings, i, hit, m1, lamp) * gas_both(info, m1, m0, 0.75 * (1.0 + back * back), f);
  }
  return o;
}

fn gas_ringed(rings: u32, sun: u32, hit: GasHit, m1: f32, s: vec4f) -> f32 {
  if (rings == 0u) { return 1.0; }
  return ring_passed(ring_load(rings - 1u), sun, hit.at, s.xyz, hit.foot / max(m1, 0.15), s.w);
}

fn gas_light(info: u32, map: u32, light: u32, near_row: u32, radiusKm: f32, hit: GasHit) -> vec3f {
  let beside = gas_row(near_row, 0u);
  let rings = select(0u, near_row + 3u, beside.y > 0.5);
  let n = hit.normal;
  let v = hit.eye;
  let m1 = dot(n, v);
  let band = gas_row(info, 0u);
  let steps = gas_row(info, 1u);
  let level = max(log2(hit.foot * steps.x / (GAS_PI * sqrt(max(m1, 0.06)))), 0.0);
  if (gas_row(info, 4u).w > 0.5) { return gas_far_light(info, map, rings, hit, m1, level); }
  let raw = gas_map(map, info, n, 0u, level);
  let c = max(length(n.xy), 1e-6);
  var cloud = raw.x * steps.y;
  var dye = raw.y * steps.z;
  var near = GasPiece(0.0, 0.0, 0.0, 0.0, 1.0);
  for (var k = 0u; k < u32(beside.x) && band.w > 0.0; k++) {
    let at = bitcast<vec4u>(gas_row(near_row, 1u))[k];
    let one = gas_piece(at, band.x, n, v, gas_row(info, GAS_LAMPS).xyz, hit.foot);
    cloud = mix(cloud, one.cloud * steps.y, one.part);
    dye = mix(dye, one.dye * steps.z, one.part);
    near = GasPiece(near.part + one.part * (1.0 - near.part), 0.0, 0.0, mix(near.clear, one.clear, one.part), mix(near.lit, one.lit, one.part));
  }
  let rise = (raw.zw * 2.0 - 1.0) * steps.w;
  let relief = gas_row(info, 5u).xy;
  let clearings = gas_row(info, 5u).w;
  let columns = u32(gas_row(info, 2u).w);
  var hole = vec4f(0.0);
  if (clearings > 0.0) { hole = mix(gas_map(map, info, n, 1u, level), vec4f(near.clear, 0.8, 0.0, 0.0), near.part); }
  var o = vec3f(0.0);
  for (var i = 0u; i < u32(band.w); i++) {
    let lamp = gas_row(info, GAS_LAMPS + 2u * i);
    let s = lamp.xyz;
    let m0 = dot(n, s);
    if (m0 < -0.4) { continue; }
    let seen = gas_between(m0, m1, dot(v, s));
    var sent = gas_column(light, info, seen, cloud, dye);
    if (hole.x > 0.0) {
      let one = mix(gas_tile(light, columns, clearings, seen.row, seen.at), gas_tile(light, columns, clearings + 1.0, seen.row, seen.at), hole.y);
      let two = mix(gas_tile(light, columns, clearings, seen.row + 1.0, seen.at), gas_tile(light, columns, clearings + 1.0, seen.row + 1.0, seen.at), hole.y);
      sent = mix(sent, mix(one, two, seen.part), hole.x);
    }
    var day = 1.0;
    if (c > 1e-3) {
      let q = clamp((m0 - 0.04) / 0.25, 0.0, 1.0) * clamp((m1 - 0.1) / 0.3, 0.0, 1.0);
      day *= clamp(1.0 - relief.x * q * (rise.x * (n.x * s.y - n.y * s.x) / c + rise.y * (c * s.z - n.z * dot(n.xy, s.xy) / c)) / max(m0, 0.06), 0.35, 1.7);
    }
    if (relief.y > 0.0 && m0 > 0.03) {
      for (var e = 0; e < 3; e++) {
        let q = relief.y * (0.55 + 0.45 * f32(e)) / max(m0, 0.12);
        let h = gas_map(map, info, normalize(n + (s - m0 * n) * q), 0u, level).x * steps.y;
        day *= 1.0 - 0.10 * clamp((h - cloud - 0.5) / 1.6, 0.0, 1.0) * clamp((m1 - 0.08) / 0.25, 0.0, 1.0) * clamp((m0 - 0.1) / 0.3, 0.0, 1.0);
      }
    }
    if (i == 0u) { day = mix(day, near.lit, near.part); }
    o += gas_row(info, GAS_LAMPS + 2u * i + 1u).xyz * sent * day * gas_day(m0) * gas_ringed(rings, i, hit, m1, lamp);
  }
  if (rings > 0u && band.w > 0.0) {
    let back = ring_back(ring_load(rings - 1u), n, gas_row(info, GAS_LAMPS).xyz) * gas_row(info, GAS_LAMPS + 1u).xyz;
    if (any(back > vec3f(0.0))) { o += back * gas_column(light, info, GasSeen(4.0, 0.0, vec2f(39.75, 5.905)), cloud, dye) * (0.75 + 0.25 * m1) * (1.0 - exp(-4.0 * max(m1, 0.0))); }
  }
  o += gas_night(info, light, n, v, m1, hit.foot, radiusKm);
  let white = gas_column(light, info, GasSeen(1.0, 0.0, vec2f(39.5, 0.0)), cloud, dye);
  return o + clamp(1.0 - white, vec3f(0.0), vec3f(1.0)) * gas_heat(info, gas_row(info, 3u).w + 7.0 * (1.0 - raw.x));
}

// source: near.py `view` of cloud/planet-giants, thin air over the edge; e0d9805e3 giant.wgsl `giant_rim` for those of a closed form
fn gas_rim(info: u32, hit: GasHit, thin: f32) -> vec3f {
  let law = gas_row(info, 4u).w;
  let air = gas_row(info, GAS_AIR).xyz;
  let lamps = u32(gas_row(info, 0u).w);
  var o = vec3f(0.0);
  for (var i = 0u; i < lamps; i++) {
    let s = gas_row(info, GAS_LAMPS + 2u * i).xyz;
    let light = gas_row(info, GAS_LAMPS + 2u * i + 1u).xyz;
    if (law < 0.5) {
      let tau = 1.2 * exp(-clamp(hit.over / thin - 0.74, 0.0, 60.0));
      o += light * 0.325 * (1.0 - exp(-tau * air)) * smoothstep(0.0, 0.25, dot(hit.normal, s));
      continue;
    }
    let tau = 1.2 * exp(-min(hit.over / thin, 50.0));
    let wide = sqrt(4.0 * thin);
    let c = dot(hit.eye, s);
    o += light * 0.25 * (1.0 - exp(-tau)) * air * (0.75 * (1.0 + c * c) + 6.0 * exp(-(1.0 + c) / 0.12)) * smoothstep(-wide, wide, dot(hit.normal, s));
  }
  return o;
}

fn gas_go(slot: u32, primOff: u32, toM: f32, last: bool) -> VolumePart {
  let hit = gasHits[slot];
  if (hit.reached || toM < hit.far) { return VolumePart(vec3f(0.0), vec3f(1.0), 0u); }
  gasHits[slot].reached = true;
  gasSteps += 1u;
  let blocks = bitcast<vec4u>(prim_data[primOff + 3u]);
  var light = vec3f(0.0);
  if (hit.cover < 1.0) { light += (1.0 - hit.cover) * gas_rim(blocks.y, hit, prim_data[primOff + 2u].w); }
  if (hit.cover > 0.0) { light += hit.cover * gas_light(blocks.y, blocks.x, blocks.z, blocks.w, prim_data[primOff + 2u].x / 1000.0, hit); }
  return VolumePart(light, vec3f(1.0 - hit.cover), 1u);
}
