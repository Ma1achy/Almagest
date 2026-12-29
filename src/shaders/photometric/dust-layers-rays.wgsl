// Which rays the march by layers takes in a frame (reconstruct/rays.ts). The picture is cut into blocks of 32 x 8 texels. Each block gets the
// texels of `mask`, bit x + 2y of every 2 x 4 cell, and the blocks whose score is highest all of theirs, until the spare units are spent.
// A unit is one tile of 16 x 2 rays; its record is read by dust-layers-march.wgsl.
struct Allot {
  blocks: vec2u, units: u32, mask: u32,   // units: all there are
  turn: u32, sampled: u32, pad: vec2u,    // sampled: texels whose light was summed
}
@group(0) @binding(0) var<storage, read_write> list: array<u32>;
// One score for each block, then the light that counts as bright (f32) and the sum of the light over it (dust-layers.wgsl).
@group(0) @binding(1) var<storage, read_write> score: array<u32>;
@group(0) @binding(2) var<uniform> u: Allot;
@group(0) @binding(3) var out_l: texture_storage_2d<rgba32uint, write>;
// No ray of this frame has been anywhere yet.
@compute @workgroup_size(8, 8)
fn blank(@builtin(global_invocation_id) id: vec3u) { textureStore(out_l, id.xy, vec4u(0xffffffffu)); }

const BINS: u32 = 32u;
const SCORES: u32 = 1023u; // dust-layers.wgsl writes 0 to this
var<workgroup> bins: array<atomic<u32>, 32>;
var<workgroup> counts: array<vec2u, 64>;
var<workgroup> from_bin: array<vec2u, 64>;
var<workgroup> cut_bin: u32;
var<workgroup> above: u32;
var<workgroup> in_cut: u32;
var<workgroup> taken: u32;

// A block asks for its neighbours too: what is seen in one moves into the next.
fn bin_of(i: u32) -> u32 {
  let x = i % u.blocks.x;
  let y = i / u.blocks.x;
  var s = score[i];
  if (x > 0u) { s = max(s, score[i - 1u]); }
  if (x + 1u < u.blocks.x) { s = max(s, score[i + 1u]); }
  if (y > 0u) { s = max(s, score[i - u.blocks.x]); }
  if (y + 1u < u.blocks.y) { s = max(s, score[i + u.blocks.x]); }
  return min(s * BINS / (SCORES + 1u), BINS - 1u);
}
fn record(i: u32, sub: u32, whole: bool) -> u32 { return (i % u.blocks.x) | ((i / u.blocks.x) << 10u) | (sub << 22u) | select(0u, 1u << 25u, whole); }
fn put(slot: u32, r: u32) { if (slot < u.units) { list[slot] = r; } }

@compute @workgroup_size(64)
fn allot(@builtin(local_invocation_index) li: u32) {
  let n = u.blocks.x * u.blocks.y;
  let each = countOneBits(u.mask);
  let chunk = (n + 63u) / 64u;
  let lo = min(li * chunk, n);
  let hi = min(lo + chunk, n);
  for (var i = lo; i < hi; i++) { atomicAdd(&bins[bin_of(i)], 1u); }
  workgroupBarrier();
  if (li == 0u) {
    let room = select(0u, (u.units - min(u.units, n * each)) / max(8u - each, 1u), each < 8u);
    var sum = 0u;
    var b = BINS;
    // Bin 0 asks for nothing.
    while (b > 1u && sum + atomicLoad(&bins[b - 1u]) <= room) { b -= 1u; sum += atomicLoad(&bins[b]); }
    above = sum;
    cut_bin = select(0u, b - 1u, b > 1u);
    in_cut = atomicLoad(&bins[cut_bin]);
    taken = select(0u, room - sum, b > 1u);
  }
  let first = workgroupUniformLoad(&above);
  let cut = workgroupUniformLoad(&cut_bin);
  let many = max(workgroupUniformLoad(&in_cut), 1u);
  let more = workgroupUniformLoad(&taken);
  var c = vec2u(0u);
  for (var i = lo; i < hi; i++) { let b = bin_of(i); c += vec2u(u32(b > cut), u32(b == cut)); }
  counts[li] = c;
  workgroupBarrier();
  if (li == 0u) {
    var sum = vec2u(0u);
    for (var k = 0u; k < 64u; k++) { from_bin[k] = sum; sum += counts[k]; }
  }
  workgroupBarrier();
  var rank = from_bin[li];
  for (var i = lo; i < hi; i++) {
    let b = bin_of(i);
    var whole = b > cut;
    var place = rank.x;
    if (whole) { rank.x += 1u; }
    // Of the last bin only some have room: others in the next picture.
    if (b == cut) { place = (rank.y + u.turn * more) % many; whole = place < more; place += first; rank.y += 1u; }
    var m = u.mask;
    for (var k = 0u; k < each; k++) {
      put(i * each + k, record(i, select(firstTrailingBit(m), k, whole), whole));
      m &= m - 1u;
    }
    if (whole) { for (var k = each; k < 8u; k++) { put(n * each + place * (8u - each) + k - each, record(i, k, true)); } }
  }
  // The units nobody took.
  if (li == 0u) {
    // Five times the picture's mean light, found again for every picture.
    let bright = bitcast<f32>(score[n]);
    let mean = f32(score[n + 1u]) / 64.0 / f32(max(u.sampled, 1u));
    score[n] = bitcast<u32>(clamp(select(1.0, bright, bright > 0.0) * clamp(5.0 * mean, 1.0 / 64.0, 40.0), 1e-30, 1e30));
    score[n + 1u] = 0u;
  }
  let used = n * each + (first + more) * (8u - each);
  for (var s = used + li; s < u.units; s += 64u) { put(s, 0xffffffffu); }
  storageBarrier();
  workgroupBarrier();
  for (var i = lo; i < hi; i++) { score[i] = 0u; }
}
