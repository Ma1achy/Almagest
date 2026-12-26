export const KS_PREP_WGSL = /* wgsl */`
struct KsWork {
  cnt: array<u32, 4>,
  num: array<u32, 4>,
  pad: array<u32, 8>,
  data: array<u32>,
}
@group(0) @binding(0) var<storage, read_write> ks: KsWork;
@group(0) @binding(1) var<storage, read_write> ind: array<u32, 16>;

var<workgroup> wg_cnt: array<vec4u, 64>;
var<workgroup> wg_off: array<vec4u, 64>;

// Deterministic 2D-ordered tile compaction: preserves exact 2D screen order
// across all four tile queues with zero global atomics.
@compute @workgroup_size(64)
fn prep_scan(@builtin(local_invocation_index) li: u32) {
  let n_tiles = ks.pad[0];
  let stride = ks.pad[1];
  let chunk = (n_tiles + 63u) / 64u;
  let lo = min(li * chunk, n_tiles);
  let hi = min(lo + chunk, n_tiles);
  var c = vec4u(0u);
  for (var i = lo; i < hi; i++) {
    let cls = ks.data[i];
    if (cls == 1u) { c.x += 1u; }
    else if (cls == 2u) { c.y += 1u; }
    else if (cls == 3u) { c.z += 1u; }
    else if (cls == 4u) { c.w += 1u; }
  }
  wg_cnt[li] = c;
  workgroupBarrier();
  if (li == 0u) {
    var acc = vec4u(0u);
    for (var k = 0u; k < 64u; k++) {
      wg_off[k] = acc;
      acc += wg_cnt[k];
    }
    ks.num[0] = acc.x; ks.num[1] = acc.y; ks.num[2] = acc.z; ks.num[3] = acc.w;
    for (var q = 0u; q < 4u; q++) {
      ind[4u * q + 0u] = ks.num[q];
      ind[4u * q + 1u] = 1u;
      ind[4u * q + 2u] = 1u;
      ind[4u * q + 3u] = 0u;
    }
  }
  workgroupBarrier();
  var off = wg_off[li];
  for (var i = lo; i < hi; i++) {
    let cls = ks.data[i];
    if (cls == 1u) { ks.data[stride + off.x] = i; off.x += 1u; }
    else if (cls == 2u) { ks.data[2u * stride + off.y] = i; off.y += 1u; }
    else if (cls == 3u) { ks.data[3u * stride + off.z] = i; off.z += 1u; }
    else if (cls == 4u) { ks.data[4u * stride + off.w] = i; off.w += 1u; }
  }
}
`;
