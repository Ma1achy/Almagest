// #import ../../picture/radiance.wgsl
struct Seen { ray: u32, turn: u32, origin: u32, before: f32, last: f32 }
struct WatchTurn { turn: u32, width: u32, height: u32, fresh: u32 }
@group(0) @binding(0) var<storage, read> rays: array<SparsePixel>;
@group(0) @binding(1) var<storage, read> history: array<u32>;
@group(0) @binding(2) var<storage, read> finished: array<RadiancePixel>;
@group(0) @binding(3) var<uniform> now: WatchTurn;
@group(0) @binding(4) var<storage, read_write> seen: array<Seen>;

const UNREACHED = 0u;
const OWN_RAY = 1u;
const SMOOTHED = 2u;
const BETWEEN = 3u;
const CARRIED = 4u;
// source: resolve.wgsl FLAG_FILLED, light laid between rays, in the history and in the finished picture
const LAID = 128u;

// source: Fowler, Noll and Vo 1991, FNV-1a over whole words
fn mixed(hash: u32, word: u32) -> u32 { return (hash ^ word) * 16777619u; }
fn rayWord(p: SparsePixel) -> u32 {
  let light = p.radiance;
  return mixed(mixed(mixed(mixed(2166136261u, bitcast<u32>(light.x)), bitcast<u32>(light.y)), bitcast<u32>(light.z)), p.samples);
}

@compute @workgroup_size(8, 8) fn watchLight(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= now.width || id.y >= now.height) { return; }
  let n = id.y * now.width + id.x;
  let ray = rays[n];
  let word = rayWord(ray);
  let traced = (ray.flags & FLAG_TRACED) != 0u;
  let filled = (history[8u * n + 7u] & LAID) != 0u;
  let light = finished[n].radiance.x + finished[n].radiance.y + finished[n].radiance.z;
  var it = seen[n];
  if (now.fresh != 0u) { it = Seen(word, 0u, UNREACHED, light, light); }
  else if (it.ray != word && traced) { it = Seen(word, now.turn, UNREACHED, it.last, light); }
  it.origin = CARRIED;
  if (filled) { it.origin = BETWEEN; }
  else if (traced) { it.origin = select(OWN_RAY, SMOOTHED, (finished[n].flags & LAID) != 0u); }
  else if (light == 0.0 && ray.samples == 0u) { it.origin = UNREACHED; }
  it.last = light;
  seen[n] = it;
}
