// #import ../../points/shaders/splat-types.wgsl
// #import ../../volume/shaders/light-planes.wgsl

// The far wings of the point spread that the live kernels leave out, for light so strong that they would show: a sun in the
// picture, or any other source. The bright pixels are listed cell by cell, so a bitten sun keeps its shape; each point of a
// coarse grid sums the wings of the cells by the laws of src/engine/camera/observe/wings.ts; the picture reads that grid and
// gives up the same light where it came from.

const RAYS_MAX = 12u;
const CELL = 16u;         // pixels
const COARSE = 4u;        // fine cells a coarse one: used where too much of the picture is bright
const FINE_MAX = 2048u;
const GRID = 4u;          // pixels a point of the glare

struct WingParams {
  size: vec2u, stride: u32, rays: u32,
  reach: f32,                                       // half-width in pixels of the square the kernels fill
  bright: f32,                                      // bright is so many times white
  corona: u32, pad: u32,
  round: vec4f,
  scatter: vec4f,                                   // amp, core, beta
  share: vec4f,                                     // light given up, by channel
  ray: array<array<vec4f, 3>, RAYS_MAX>,            // direction; k; r0^2
}
struct BrightCell { at: vec2f, spread: f32, pad: f32, flux: vec4f }
struct BrightCells { fine: atomic<u32>, coarse: atomic<u32>, pad0: u32, pad1: u32, cells: array<BrightCell> }

@group(0) @binding(0) var<uniform> wings: WingParams;
@group(0) @binding(3) var<storage, read_write> list: BrightCells;
@group(0) @binding(4) var<storage, read_write> glare: array<vec4f>;
@group(0) @binding(5) var<storage, read> corona: array<f32>;
@group(0) @binding(6) var<storage, read> auto_exp: array<f32>;
@group(0) @binding(7) var<uniform> obs: ObsUniform;

fn white() -> f32 {
  let span = auto_exp[6] - auto_exp[5];
  return select(auto_exp[2] * 10.0, span, span > 0.0) * obs.flux_cfg.x;
}
// The part of a pixel's light whose wings are drawn.
fn wing_source(requested: vec3f, available: vec3f, share: vec3f) -> vec3f {
  let debit = share * requested;
  var fraction = 1.;
  for (var i=0u; i<3u; i++) {
    if (debit[i] > 0.) { fraction = min(fraction,0.5*available[i]/debit[i]); }
  }
  return requested * fraction;
}
fn bright(p: vec2u, limit: f32) -> vec3f {
  let v = max(sceneAt(p.y * wings.stride + p.x).xyz, vec3f(0.0));
  let top = max(v.x, max(v.y, v.z));
  if (!(limit > 0.0) || !(top > limit) || !(top < 1e37)) { return vec3f(0.0); }
  let available = resultAt(p.y*wings.size.x+p.x);
  return wing_source(v * smoothstep(limit, 4.0 * limit, top),available,wings.share.xyz);
}

var<workgroup> sum_light: array<vec4f, 64>;    // light; its weight
var<workgroup> sum_place: array<vec4f, 64>;    // weight x place; weight x place^2

// Join the lanes' sums into the first.
fn list_cell(lane: u32, origin: vec2f, slot_base: u32, coarse: bool) {
  for (var step = 32u; step > 0u; step /= 2u) {
    workgroupBarrier();
    if (lane < step) { sum_light[lane] += sum_light[lane + step]; sum_place[lane] += sum_place[lane + step]; }
  }
  workgroupBarrier();
  if (lane != 0u || sum_light[0].w <= 0.0) { return; }
  var slot = 0u;
  if (coarse) { slot = atomicAdd(&list.coarse, 1u); }
  else { slot = atomicAdd(&list.fine, 1u); if (slot >= FINE_MAX) { return; } }
  let mid = sum_place[0].xy / sum_light[0].w;
  let var2 = max(sum_place[0].zw / sum_light[0].w - mid * mid, vec2f(0.0));
  // An evenly lit cell of width s has a variance of s^2 / 12 along each axis.
  list.cells[slot_base + slot] = BrightCell(origin + mid, max(f32(GRID), sqrt(6.0 * (var2.x + var2.y))), 0.0, vec4f(sum_light[0].xyz, 0.0));
}
fn take(lane: u32, origin: vec2u, side: u32) {
  let limit = wings.bright * white();
  var light = vec4f(0.0);
  var place = vec4f(0.0);
  for (var i = lane; i < side * side; i += 64u) {
    let at = vec2u(i % side, i / side);
    let p = origin + at;
    if (any(p >= wings.size)) { continue; }
    let v = bright(p, limit);
    let w = v.x + v.y + v.z;
    let q = vec2f(at) + 0.5;
    light += vec4f(v, w);
    place += w * vec4f(q, q * q);
  }
  sum_light[lane] = light;
  sum_place[lane] = place;
}
@compute @workgroup_size(64) fn list_fine(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) lane: u32) {
  take(lane, g.xy * CELL, CELL);
  list_cell(lane, vec2f(g.xy * CELL), 0u, false);
}
@compute @workgroup_size(64) fn list_coarse(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) lane: u32) {
  take(lane, g.xy * CELL * COARSE, CELL * COARSE);
  list_cell(lane, vec2f(g.xy * CELL * COARSE), FINE_MAX, true);
}

fn grid_size() -> vec2u { return (wings.size + GRID - 1u) / GRID; }

@compute @workgroup_size(8, 8) fn spread_wings(@builtin(global_invocation_id) id: vec3u) {
  let size = grid_size();
  let fine = atomicLoad(&list.fine);
  if (fine == 0u || any(id.xy >= size)) { return; }
  let few = fine <= FINE_MAX;
  let first = select(FINE_MAX, 0u, few);
  let count = select(atomicLoad(&list.coarse), fine, few);
  let p = (vec2f(id.xy) + 0.5) * f32(GRID);
  var light = vec3f(0.0);
  for (var i = 0u; i < count; i++) {
    let c = list.cells[first + i];
    let d = p - c.at;
    // A cell is not a point: no closer than its own width.
    let r2 = dot(d, d) + 0.25 * c.spread * c.spread;
    let r = sqrt(r2);
    // Outside the kernels' square only, its edge blurred by the cell's width.
    let t = clamp((max(abs(d.x), abs(d.y)) - wings.reach) / c.spread + 0.5, 0.0, 1.0);
    if (t <= 0.0) { continue; }
    var scatter = wings.scatter.x * pow(1.0 + r2 / (wings.scatter.y * wings.scatter.y), -wings.scatter.z);
    if (wings.corona > 0u) {
      let a = (1.0 + atan2(d.y, d.x) / 6.28318531) * f32(wings.corona);
      let k = u32(a);
      let v = mix(corona[k % wings.corona], corona[(k + 1u) % wings.corona], fract(a));
      scatter *= 1.0 + (v - 1.0) * min(1.0, r / wings.scatter.y);
    }
    var w = wings.round.xyz / (r2 * r) + scatter;
    for (var k = 0u; k < wings.rays; k++) {
      let ray = wings.ray[k];
      let across = abs(d.x * ray[0].y - d.y * ray[0].x);
      // As wide as a pixel's shadow along the ray: a slanted ray then gives the same light wherever it crosses the pixels.
      let half = c.spread * (abs(ray[0].x) + abs(ray[0].y));
      if (across < half) { w += (1.0 - across / half) / half * ray[1].xyz / (r2 + ray[2].xyz); }
    }
    light += t * w * c.flux.xyz;
  }
  glare[id.y * size.x + id.x] = vec4f(light, 0.0);
}

@compute @workgroup_size(8, 8) fn add_wings(@builtin(global_invocation_id) id: vec3u) {
  if (atomicLoad(&list.fine) == 0u || any(id.xy >= wings.size)) { return; }
  let size = grid_size();
  let q = clamp((vec2f(id.xy) + 0.5) / f32(GRID) - 0.5, vec2f(0.0), vec2f(size - 1u));
  let a = vec2u(q);
  let b = min(a + 1u, size - 1u);
  let f = q - vec2f(a);
  let add = mix(mix(glare[a.y * size.x + a.x], glare[a.y * size.x + b.x], f.x), mix(glare[b.y * size.x + a.x], glare[b.y * size.x + b.x], f.x), f.y).xyz;
  let i = id.y * wings.size.x + id.x;
  let was = resultAt(i);
  setResult(i, was - wings.share.xyz * bright(id.xy, wings.bright * white()) + add, id.y * wings.stride + id.x);
}
