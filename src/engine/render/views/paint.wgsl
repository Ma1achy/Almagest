struct Params {
  size: vec2f, pointer: vec2f,
  channel: vec4f,
  focalPx: f32, nearM: f32, low: f32, high: f32,
  what: u32, items: u32, tilePx: f32, strength: f32,
  logarithmic: u32, steps: u32, stops: u32, fadeM: f32,
}
struct Item { ends: vec4u, value: f32, known: u32, spare: vec2u }
@group(0) @binding(0) var<uniform> params: Params;
@group(0) @binding(1) var rowsAt: texture_2d<u32>;
@group(0) @binding(2) var depthAt: texture_depth_2d;
@group(0) @binding(3) var counts: texture_2d<f32>;
@group(0) @binding(4) var<storage, read> items: array<Item>;
@group(0) @binding(5) var<storage, read> palette: array<vec4f>;

const UNKNOWN = -1.0;
const DISTANCE = 0u;
const TILT = 1u;
const COUNT = 2u;
const TILES = 3u;
const ITEM = 4u;
const SEAM = 5u;
const SHAPE = 6u;
const MATTER = 7u;
const SURFACE_LEVEL = 8u;
const GROUND = 9u;

fn itemOf(id: vec2u) -> i32 {
  if id.x == 0u || id.x > 4u { return -1; }
  let group = id.x - 1u;
  var low = 0u;
  var high = params.items;
  while low < high {
    let middle = (low + high) / 2u;
    if items[middle].ends[group] > id.y { high = middle; } else { low = middle + 1u; }
  }
  return select(-1, i32(low), low < params.items);
}
fn itemAt(px: vec2i) -> i32 { return itemOf(textureLoad(rowsAt, px, 0).xy); }
fn itemValue(px: vec2i) -> f32 {
  let item = itemAt(px);
  if item < 0 { return UNKNOWN; }
  let row = items[item];
  return select(UNKNOWN, row.value, row.known != 0u);
}
fn inside(px: vec2i) -> bool { return all(px >= vec2i(0)) && all(px < vec2i(params.size)); }
fn axialM(px: vec2i) -> f32 {
  if !inside(px) { return UNKNOWN; }
  let depth = textureLoad(depthAt, px, 0);
  // source: flat.wgsl clip: pins and what is written on the screen stand at half the depth or nearer, all else at nearM over its distance
  if depth <= 0.0 || depth >= 0.5 { return UNKNOWN; }
  return params.nearM / depth;
}
fn rayAt(px: vec2i) -> vec3f { return vec3f((vec2f(px) + 0.5 - 0.5 * params.size) / params.focalPx, 1.0); }
fn metresAt(px: vec2i) -> f32 {
  let axial = axialM(px);
  return select(UNKNOWN, axial * length(rayAt(px)), axial > 0.0);
}

fn slopeAlong(px: vec2i, along: vec2i, here: f32) -> vec3f {
  let after = axialM(px + along);
  let before = axialM(px - along);
  let forward = after > 0.0 && (before <= 0.0 || abs(after - here) <= abs(before - here));
  if forward { return rayAt(px + along) * after - rayAt(px) * here; }
  return rayAt(px) * here - rayAt(px - along) * before;
}
fn normalAt(px: vec2i) -> vec3f {
  let here = axialM(px);
  if here <= 0.0 || textureLoad(rowsAt, px, 0).x != 1u { return vec3f(0); }
  let n = cross(slopeAlong(px, vec2i(0, 1), here) / here, slopeAlong(px, vec2i(1, 0), here) / here);
  let long = length(n);
  if !(long > 0.0) { return vec3f(0); }
  return n / long * select(-1.0, 1.0, dot(n, rayAt(px)) < 0.0);
}
fn tiltAt(px: vec2i) -> f32 {
  let n = normalAt(px);
  if all(n == vec3f(0)) { return UNKNOWN; }
  return degrees(acos(clamp(-dot(n, normalize(rayAt(px))), 0.0, 1.0)));
}
fn surfaceLevel(px: vec2i) -> f32 {
  if textureLoad(rowsAt, px, 0).x != 1u { return UNKNOWN; }
  return itemValue(px);
}
fn seamAt(px: vec2i) -> f32 {
  let here = surfaceLevel(px);
  if here < 0.0 { return UNKNOWN; }
  var beside = array<vec2i, 4>(vec2i(1, 0), vec2i(-1, 0), vec2i(0, 1), vec2i(0, -1));
  var most = 0.0;
  for (var k = 0; k < 4; k++) {
    let near = px + beside[k];
    if !inside(near) { continue; }
    let there = surfaceLevel(near);
    if there >= 0.0 { most = max(most, abs(there - here)); }
  }
  return most;
}
fn valueAt(px: vec2i) -> f32 {
  switch params.what {
    case DISTANCE: { return metresAt(px); }
    case TILT: { return tiltAt(px); }
    case COUNT: { return dot(textureLoad(counts, px, 0), params.channel); }
    case TILES: { return dot(textureLoad(counts, vec2i(vec2f(px) / params.tilePx), 0), params.channel); }
    case ITEM: { return itemValue(px); }
    case SURFACE_LEVEL: { return surfaceLevel(px); }
    case SHAPE, MATTER, GROUND: { return textureLoad(counts, px, 0).w; }
    default: { return seamAt(px); }
  }
}

fn colourOf(value: f32) -> vec3f {
  if value < 0.0 { return vec3f(0); }
  if params.steps > 0u { return palette[u32(round(value)) % params.steps].rgb; }
  var share = (value - params.low) / max(params.high - params.low, 1e-30);
  if params.logarithmic != 0u { share = log(max(value, 1e-30) / params.low) / max(log(params.high / params.low), 1e-6); }
  let at = saturate(share) * f32(params.stops - 1u);
  let first = min(u32(at), params.stops - 2u);
  return mix(palette[first].rgb, palette[first + 1u].rgb, at - f32(first));
}

@vertex fn cover(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0, 1);
}
@fragment fn paint(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let px = vec2i(at.xy);
  if params.what == TILT {
    let n = normalAt(px);
    return vec4f(select(0.5 + 0.5 * vec3f(n.x, -n.y, -n.z), vec3f(0), all(n == vec3f(0))), params.strength);
  }
  var light = 1.0;
  if params.fadeM > 0.0 {
    let away = metresAt(px);
    if away > params.fadeM { light = params.fadeM / away; }
  }
  if params.what == SHAPE || params.what == MATTER || params.what == GROUND {
    let reading = textureLoad(counts, px, 0);
    if reading.w < 0.0 { return vec4f(0.0, 0.0, 0.0, select(params.strength, 0.0, params.what == GROUND && params.channel.x > 0.0)); }
    if reading.x >= 0.0 { return vec4f(reading.xyz * light * light, params.strength); }
  }
  return vec4f(colourOf(valueAt(px)) * light * light, params.strength);
}

const GRID = vec2f(64, 36);
@fragment fn probe(@builtin(position) at: vec4f) -> @location(0) f32 {
  if at.y < GRID.y { return valueAt(vec2i(at.xy / GRID * params.size)); }
  let px = vec2i(params.pointer);
  if !inside(px) { return UNKNOWN; }
  switch u32(at.x) {
    case 0u: { return valueAt(px); }
    case 1u: { return f32(itemAt(px)); }
    case 2u: { return f32(textureLoad(rowsAt, px, 0).x); }
    case 3u: { return metresAt(px); }
    default: { return UNKNOWN; }
  }
}
