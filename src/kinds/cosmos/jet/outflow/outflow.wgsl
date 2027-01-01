// #import ../stored.wgsl
// #import ../../../../core/math/integration/ray-step.wgsl

// source: cloud/live-jets volume/flow.wgsl FL_STEP, FL_FOOT, FL_SMALL; its march had a texel of two pixels
const OUTFLOW_STEP: f32 = 1.5;
const OUTFLOW_FOOT: f32 = 1.0;
const OUTFLOW_WHOLE_FOOT: f32 = 2.5;
const OUTFLOW_SMALL_PX: f32 = 150.0;
const OUTFLOW_MOST_STEPS: u32 = 1024u;

struct OutflowSum { shone: vec3f, reads: u32 }
struct OutflowRay { from_cells: vec3f, way: vec3f, at: f32, end: f32, seed: f32, reads: u32 }
var<private> outflow_rays: array<OutflowRay, CUSTOM_VOLS>;
var<private> outflow_steps: u32;
fn outflow_begin() { outflow_steps = 0u; }
fn outflow_reading(reading: u32) -> u32 { return select(0u, outflow_steps, reading == 2u); }

fn outflow_row(primOff: u32) -> u32 { return bitcast<vec4u>(prim_data[primOff + 3u]).w; }
fn outflow_word(base: u32, at: u32) -> u32 { return bitcast<u32>(volume_store[base + (at >> 2u)][at & 3u]); }

// source: OURS, lengths of a ray are counted in cells of the flow
fn outflow_span(slot: u32, primOff: u32, frameRay: vec3f, eyeF: vec3f, opaqueM: f32, seed: f32) -> vec2f {
  let row = outflow_row(primOff);
  let place = volume_store[row + 3u];
  let from_star = (eyeF - place.xyz) * (prim_data[primOff + 1u].x / place.w);
  let x = volume_store[row];
  let y = volume_store[row + 1u];
  let z = volume_store[row + 2u];
  let from_cells = vec3f(dot(from_star, x.xyz) + x.w, dot(from_star, y.xyz) + y.w, dot(from_star, z.xyz) + z.w);
  let way = vec3f(dot(frameRay, x.xyz), dot(frameRay, y.xyz), dot(frameRay, z.xyz));
  let bounds = fl_box_bounds(from_cells, way, volume_store[row + 4u].xyz);
  let near = max(bounds.x, 1e-3);
  let end = min(bounds.y, opaqueM / place.w);
  if (!(end > near)) { return vec2f(1.0, 0.0); }
  outflow_rays[slot] = OutflowRay(from_cells, way, near, end, seed, 0u);
  return vec2f(near, end) * place.w;
}

fn outflow_blocks(dims: vec3f, level: u32) -> vec3u {
  return max((vec3u(dims) >> vec3u(level)) + vec3u(7u), vec3u(8u)) >> vec3u(3u);
}
struct OutflowBlock { word: u32, at: vec3u }
fn outflow_block(row: u32, base: u32, dims: vec3f, cells: vec3f, level: u32) -> OutflowBlock {
  let blocks = outflow_blocks(dims, level);
  let at = min(vec3u(max(cells, vec3f(0.0)) / OUTFLOW_SIDE), blocks - vec3u(1u));
  let table = bitcast<u32>(volume_store[row + OUTFLOW_TABLES + (level >> 2u)][level & 3u]);
  return OutflowBlock(outflow_word(base, table + (at.z * blocks.y + at.y) * blocks.x + at.x), at);
}

fn outflow_cell(base: u32, first: u32, at: vec3u) -> vec4f {
  return unpack4x8unorm(outflow_word(base, first + (at.z * OUTFLOW_HELD + at.y) * OUTFLOW_HELD + at.x));
}
fn outflow_code(row: u32, base: u32, dims: vec3f, cells: vec3f, level: u32) -> vec4f {
  let last = vec3f(max((vec3u(dims) >> vec3u(level)), vec3u(1u))) - vec3f(1.0);
  let p = clamp(cells - vec3f(0.5), vec3f(0.0), last);
  let brick = outflow_block(row, base, dims, p, level);
  if ((brick.word & OUTFLOW_FILLED) == 0u) { return vec4f(0.0); }
  let local = p - OUTFLOW_SIDE * vec3f(brick.at);
  let i = min(vec3u(local), vec3u(OUTFLOW_HELD - 2u));
  let f = local - vec3f(i);
  let first = bitcast<u32>(volume_store[row + OUTFLOW_LIGHT].w) + OUTFLOW_WORDS * (brick.word ^ OUTFLOW_FILLED);
  let o = vec2u(0u, 1u);
  let low = mix(mix(outflow_cell(base, first, i), outflow_cell(base, first, i + o.yxx), f.x), mix(outflow_cell(base, first, i + o.xyx), outflow_cell(base, first, i + o.yyx), f.x), f.y);
  let high = mix(mix(outflow_cell(base, first, i + o.xxy), outflow_cell(base, first, i + o.yxy), f.x), mix(outflow_cell(base, first, i + o.xyy), outflow_cell(base, first, i + o.yyy), f.x), f.y);
  return mix(low, high, f.z);
}

// source: cloud/live-jets volume/flow.wgsl fl_soften, a read moved by up to half a cell along the R3 sequence (Roberts 2018)
fn outflow_soften(ray: OutflowRay, texel: f32) -> vec3f {
  let amount = clamp(2.0 - 2.0 * texel, 0.0, 1.0);
  let start = vec3f(ray.seed, fract(ray.seed * 113.7), fract(ray.seed * 271.3));
  return amount * (fract(start + f32(ray.reads) * vec3f(0.8191725, 0.6710436, 0.5497005)) - vec3f(0.5));
}

// source: OURS, every part of a flow goes out at the speed of the flow: what is stored is read where it stood before it had gone `drift` cells from the star
fn outflow_gather(row: u32, begun: OutflowRay, to: f32, drift: f32) -> OutflowSum {
  let base = bitcast<u32>(volume_store[row + OUTFLOW_LIGHT + 2u].w);
  let dims = volume_store[row + 4u].xyz;
  let decades = volume_store[row + 4u].w;
  let coarsest = bitcast<u32>(volume_store[row + OUTFLOW_LIGHT + 1u].w) - 1u;
  let star_x = volume_store[row].w;
  var ray = begun;
  let inverse = 1.0 / select(ray.way, vec3f(1e-9), abs(ray.way) < vec3f(1e-9));
  var shone = vec3f(0.0);
  var reads = 0u;
  for (var i = 0u; i < OUTFLOW_MOST_STEPS && ray.at < to; i++) {
    let texel = ray.at / compose_cfg.focalPx;
    let small = clamp(2.0 - dims.x / max(texel * OUTFLOW_SMALL_PX, 1e-6), 0.0, 1.0);
    let lod = clamp(log2(max(texel * mix(OUTFLOW_FOOT, OUTFLOW_WHOLE_FOOT, small), 1.0)), 0.0, f32(coarsest));
    let level = min(u32(lod + fract(ray.seed + f32(ray.reads) * 0.61803399)), coarsest);
    let size = exp2(f32(level));
    let place = ray.from_cells + ray.at * ray.way;
    let down = place.x - star_x;
    let lobe = select(-1.0, 1.0, (down == 0.0 && ray.way.x > 0.0) || down > 0.0);
    let leaves = select(1e9, (-down) * inverse.x, down * ray.way.x < 0.0);
    if (drift > 0.0 && abs(down) < drift) {
      let beyond = (select(-drift, drift, inverse.x > 0.0) - down) * inverse.x;
      ray.at += ray_step(ray.at, min(beyond, to - ray.at) + 0.02, 0.05);
      continue;
    }
    let here = place - vec3f(lobe * drift, 0.0, 0.0);
    let brick = outflow_block(row, base, dims, here / size - vec3f(0.5), level);
    outflow_steps += 1u;
    if ((brick.word & OUTFLOW_FILLED) == 0u) {
      let clear = f32(brick.word);
      let face = (select(vec3f(brick.at) - vec3f(clear - 1.0), vec3f(brick.at) + vec3f(clear), ray.way > vec3f(0.0)) * OUTFLOW_SIDE + vec3f(0.5)) * size;
      let run = (face - here) * inverse;
      ray.at += ray_step(ray.at, min(select(1e9, leaves, drift > 0.0), min(run.x, min(run.y, run.z))) + 0.02 * size, 0.05);
      continue;
    }
    let step_cells = min(OUTFLOW_STEP * (1.0 - 0.5 * small) * size, to - ray.at);
    let read_at = here + ray.way * step_cells * mix(fract(ray.seed + f32(ray.reads) * 0.75487767), 0.5, small) + size * outflow_soften(ray, texel / size);
    let shares = fl_decode_log(outflow_code(row, base, dims, read_at / size, level), decades);
    shone += shares.xyz * step_cells;
    ray.reads += 1u;
    reads += 1u;
    ray.at += ray_step(ray.at, step_cells, 0.0);
  }
  return OutflowSum(shone, reads);
}

fn outflow_go(slot: u32, primOff: u32, toM: f32, last: bool) -> VolumePart {
  let row = outflow_row(primOff);
  var ray = outflow_rays[slot];
  let to = min(toM / volume_store[row + 3u].w, ray.end);
  let drift = volume_store[row + OUTFLOW_DRIFT];
  let first = outflow_gather(row, ray, to, drift.x);
  var shone = first.shone;
  var reads = first.reads;
  if (drift.z < 1.0) {
    let second = outflow_gather(row, ray, to, drift.y);
    shone = drift.z * shone + (1.0 - drift.z) * second.shone;
    reads += second.reads;
  }
  ray.at = max(ray.at, to);
  ray.reads += reads;
  outflow_rays[slot] = ray;
  let light = shone.x * volume_store[row + OUTFLOW_LIGHT].rgb + shone.y * volume_store[row + OUTFLOW_LIGHT + 1u].rgb + shone.z * volume_store[row + OUTFLOW_LIGHT + 2u].rgb;
  return VolumePart(light, vec3f(1.0), reads);
}
