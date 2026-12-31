// #import ../passing.wgsl
struct CompactParams {
  instanceCount: u32,
  sliceFirst: u32,
  sliceCount: u32,
  archetypeCount: u32,
  bucketCount: u32,
  sortBins: u32,
  pickOffset: u32,
  countsOffset: u32,
  doSort: u32,
  firstsOffset: u32,
  useIndirectFirstInstance: u32,
  lodBuckets: u32,
}

struct VisibleInstance {
  instanceIndex: u32,
  bucketIndex: u32,
  depthKey: u32,
  growBits: u32,
}

@group(0) @binding(0) var<uniform> cmp_cfg: CompactParams;
@group(0) @binding(1) var<storage, read> cmp_lods: array<u32>;
@group(0) @binding(2) var<storage, read> cmp_scratch: array<u32>;
@group(0) @binding(3) var<storage, read_write> cmp_counters: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read_write> indirect_args: array<u32>;
@group(0) @binding(5) var<storage, read_write> visible_instances: array<VisibleInstance>;

@compute @workgroup_size(1, 1, 1)
fn prefixBuckets() {
  let bins = max(1u, cmp_cfg.sortBins);
  let buckets = cmp_cfg.bucketCount;
  var cursor = 0u;
  var nonEmpty = 0u;
  for (var b = 0u; b < buckets; b++) {
    let firstInst = cursor;
    var bCount = 0u;
    for (var s = 0u; s < bins; s++) {
      let subIdx = b * bins + s;
      let cellIdx = cmp_cfg.countsOffset + subIdx;
      let c = atomicLoad(&cmp_counters[cellIdx]);
      atomicStore(&cmp_counters[cellIdx], cursor);
      cursor += c;
      bCount += c;
    }
    if (bCount > 0u) { nonEmpty += 1u; }
    let lodOff = cmp_cfg.archetypeCount * 8u + (b % cmp_cfg.lodBuckets) * 8u;
    let argOff = b * 5u;
    atomicStore(&cmp_counters[cmp_cfg.firstsOffset + b], firstInst);
    indirect_args[argOff] = cmp_lods[lodOff];
    indirect_args[argOff + 1u] = bCount;
    indirect_args[argOff + 2u] = cmp_lods[lodOff + 1u];
    indirect_args[argOff + 3u] = cmp_lods[lodOff + 2u];
    indirect_args[argOff + 4u] = select(0u, firstInst, cmp_cfg.useIndirectFirstInstance != 0u);
  }
  atomicStore(&cmp_counters[15u], nonEmpty);
}

@compute @workgroup_size(64, 1, 1)
fn scatterInstances(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= cmp_cfg.sliceCount) { return; }
  let instIdx = cmp_cfg.sliceFirst + gid.x;
  if (instIdx >= cmp_cfg.instanceCount) { return; }
  let pickBase = cmp_cfg.pickOffset + instIdx * 7u;
  let depthKey = cmp_scratch[pickBase + 4u];
  let growBits = cmp_scratch[pickBase + 5u];
  let ends = cmp_scratch[pickBase + 6u];
  let bins = max(1u, cmp_cfg.sortBins);
  var begins = 0u;
  for (var k = 0u; k < 4u; k++) {
    let subBucket = cmp_scratch[pickBase + k];
    if (subBucket == 0xffffffffu) { return; }
    var end = 255u;
    if (k < 3u) { end = (ends >> (8u * k)) & 0xffu; }
    let dst = atomicAdd(&cmp_counters[cmp_cfg.countsOffset + subBucket], 1u);
    visible_instances[dst] = VisibleInstance(instIdx, (subBucket / bins % cmp_cfg.lodBuckets) | passing_word(begins, end), depthKey, growBits);
    begins = end;
  }
}

fn cmp_greater_at(aIdx: u32, bIdx: u32) -> bool {
  let ad = visible_instances[aIdx].depthKey;
  let bd = visible_instances[bIdx].depthKey;
  if (ad != bd) { return ad > bd; }
  return visible_instances[aIdx].instanceIndex > visible_instances[bIdx].instanceIndex;
}

fn cmp_swap_at(aIdx: u32, bIdx: u32) {
  let ai = visible_instances[aIdx].instanceIndex;
  let ab = visible_instances[aIdx].bucketIndex;
  let ad = visible_instances[aIdx].depthKey;
  let ag = visible_instances[aIdx].growBits;
  let bi = visible_instances[bIdx].instanceIndex;
  let bb = visible_instances[bIdx].bucketIndex;
  let bd = visible_instances[bIdx].depthKey;
  let bg = visible_instances[bIdx].growBits;
  visible_instances[aIdx] = VisibleInstance(bi, bb, bd, bg);
  visible_instances[bIdx] = VisibleInstance(ai, ab, ad, ag);
}

fn cmp_sift_down(base: u32, start: u32, count: u32) {
  var root = start;
  loop {
    let child = root * 2u + 1u;
    if (child >= count) { break; }
    var swapIdx = root;
    if (cmp_greater_at(base + child, base + swapIdx)) {
      swapIdx = child;
    }
    if (child + 1u < count) {
      if (cmp_greater_at(base + child + 1u, base + swapIdx)) {
        swapIdx = child + 1u;
      }
    }
    if (swapIdx == root) { break; }
    cmp_swap_at(base + root, base + swapIdx);
    root = swapIdx;
  }
}

@compute @workgroup_size(64, 1, 1)
fn sortSubBuckets(@builtin(global_invocation_id) gid: vec3u) {
  if (cmp_cfg.doSort == 0u) { return; }
  let bins = max(1u, cmp_cfg.sortBins);
  let totalSubs = cmp_cfg.bucketCount * bins;
  if (gid.x >= totalSubs) { return; }
  let endPos = atomicLoad(&cmp_counters[cmp_cfg.countsOffset + gid.x]);
  var startPos = 0u;
  if (gid.x > 0u) {
    startPos = atomicLoad(&cmp_counters[cmp_cfg.countsOffset + gid.x - 1u]);
  }
  if (endPos <= startPos + 1u) { return; }
  let span = endPos - startPos;
  if (span <= 32u) {
    for (var i = 1u; i < span; i++) {
      let ki = visible_instances[startPos + i].instanceIndex;
      let kb = visible_instances[startPos + i].bucketIndex;
      let kd = visible_instances[startPos + i].depthKey;
      let kg = visible_instances[startPos + i].growBits;
      var j = i;
      while (j > 0u) {
        let pi = visible_instances[startPos + j - 1u].instanceIndex;
        let pb = visible_instances[startPos + j - 1u].bucketIndex;
        let pd = visible_instances[startPos + j - 1u].depthKey;
        let pg = visible_instances[startPos + j - 1u].growBits;
        if (pd < kd || (pd == kd && pi <= ki)) {
          break;
        }
        visible_instances[startPos + j] = VisibleInstance(pi, pb, pd, pg);
        j -= 1u;
      }
      visible_instances[startPos + j] = VisibleInstance(ki, kb, kd, kg);
    }
    return;
  }
  // source: MAX_INSTANCES_PER_SLICE (65536) bounds per-bin heapsort safely under the 100 ms GPU guard.
  if (span > 65536u) { return; }
  var k = span / 2u;
  loop {
    if (k == 0u) { break; }
    k -= 1u;
    cmp_sift_down(startPos, k, span);
  }
  var end = span - 1u;
  loop {
    if (end == 0u) { break; }
    cmp_swap_at(startPos, startPos + end);
    cmp_sift_down(startPos, 0u, end);
    end -= 1u;
  }
}
