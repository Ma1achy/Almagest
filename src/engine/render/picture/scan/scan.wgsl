struct Scan { width: u32, rowStart: u32, rowCount: u32, laid: u32, brightest: f32 }
@group(0) @binding(0) var<storage, read> hits: array<u32>;
@group(0) @binding(1) var<storage, read> light: array<u32>;
@group(0) @binding(2) var<storage, read_write> found: array<atomic<u32>>;
@group(0) @binding(3) var<uniform> scan: Scan;

const HIT_WORDS = 20u;
const LIGHT_WORDS = 12u;
// source: radiance.wgsl pic_hit
const FAR = 1e37;
// source: radiance.wgsl FLAG_FILLED
const FILLED = 128u;

fn noNumber(word: u32) -> bool { return (word & 0x7f800000u) == 0x7f800000u; }
fn tell(kind: u32, pixel: u32) {
  atomicAdd(&found[2u * kind], 1u);
  atomicMax(&found[2u * kind + 1u], pixel + 1u);
}

@compute @workgroup_size(8, 8)
fn scanPixels(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= scan.width || id.y >= scan.rowCount) { return; }
  let pixel = (id.y + scan.rowStart) * scan.width + id.x;
  let shown = pixel * LIGHT_WORDS;
  if (noNumber(light[shown]) || noNumber(light[shown + 1u]) || noNumber(light[shown + 2u])) { tell(0u, pixel); }
  if (scan.laid == 0u) { return; }
  let at = pixel * HIT_WORDS;
  // source: things/hits/merge.wgsl, water leaves its triangle below nought in transmission.w
  if (bitcast<f32>(hits[at + 19u]) < 0.0) {
    tell(6u, pixel);
    if ((light[shown + 11u] & FILLED) != 0u) { tell(7u, pixel); }
  }
  if (noNumber(hits[at])) { tell(1u, pixel); return; }
  let distanceM = bitcast<f32>(hits[at]);
  if (distanceM <= 0.0 || distanceM >= FAR) { return; }
  tell(2u, pixel);
  if (hits[at + 3u] != 0u) { tell(5u, pixel); }
  var broken = false;
  var dark = true;
  var clear = true;
  for (var k = 0u; k < 3u; k++) {
    let emitted = hits[at + 8u + k];
    let reflected = hits[at + 12u + k];
    let through = hits[at + 16u + k];
    broken |= noNumber(emitted) || noNumber(reflected) || noNumber(hits[at + 4u + k]) || noNumber(through);
    dark &= ((emitted | reflected) & 0x7fffffffu) == 0u;
    clear &= bitcast<f32>(through) > CLEAR;
  }
  if (broken) { tell(1u, pixel); return; }
  if (clear) { tell(3u, pixel); return; }
  if (dark) { tell(4u, pixel); return; }
  var leaves = 0.0;
  var comes = 0.0;
  for (var k = 0u; k < 3u; k++) {
    leaves = max(leaves, bitcast<f32>(hits[at + 8u + k]) + bitcast<f32>(hits[at + 12u + k]));
    comes = max(comes, bitcast<f32>(light[shown + k]));
  }
  if (comes < BLACK * leaves) { tell(8u, pixel); }
  if (scan.brightest > 0.0 && comes < FAR && comes > OVER * scan.brightest) { tell(9u, pixel); }
}
