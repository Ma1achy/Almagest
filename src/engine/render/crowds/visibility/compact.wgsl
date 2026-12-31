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
  firstsOffset: u32,
  useIndirectFirstInstance: u32,
  lodBuckets: u32,
  pad: u32,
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

@compute @workgroup_size(64, 1, 1)
fn prefixBins(@builtin(global_invocation_id) gid: vec3u) {
  let b = gid.x;
  if (b >= cmp_cfg.bucketCount) { return; }
  let bins = max(1u, cmp_cfg.sortBins);
  var cursor = 0u;
  for (var s = 0u; s < bins; s++) {
    let cellIdx = cmp_cfg.countsOffset + b * bins + s;
    let c = atomicLoad(&cmp_counters[cellIdx]);
    atomicStore(&cmp_counters[cellIdx], cursor);
    cursor += c;
  }
  atomicStore(&cmp_counters[cmp_cfg.firstsOffset + b], cursor);
}

@compute @workgroup_size(1, 1, 1)
fn prefixBuckets() {
  var cursor = 0u;
  var nonEmpty = 0u;
  for (var b = 0u; b < cmp_cfg.bucketCount; b++) {
    let firstInst = cursor;
    let bCount = atomicLoad(&cmp_counters[cmp_cfg.firstsOffset + b]);
    cursor += bCount;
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
    let bucketIdx = subBucket / bins;
    let dst = atomicLoad(&cmp_counters[cmp_cfg.firstsOffset + bucketIdx]) + atomicAdd(&cmp_counters[cmp_cfg.countsOffset + subBucket], 1u);
    visible_instances[dst] = VisibleInstance(instIdx, (bucketIdx % cmp_cfg.lodBuckets) | passing_word(begins, end), depthKey, growBits);
    begins = end;
  }
}
