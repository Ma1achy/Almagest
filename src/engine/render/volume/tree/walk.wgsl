// rows of TREE_CHIP: written by tools/build/rows/write.mjs, do not edit
const TREE_CHIP_ROWS: u32 = 3u;
const TREE_CHIP_ROOT: u32 = 0u;  // x, y, z, edge
const TREE_CHIP_SIZE: u32 = 1u;  // nx, ny, nz, cells
const TREE_CHIP_LISTS: u32 = 2u;  // first, count, nodes
// end of the rows of TREE_CHIP
// rows of TREE_WALK: written by tools/build/rows/write.mjs, do not edit
const TREE_LEVELS_MOST = 24u;
// end of the rows of TREE_WALK

struct TreeCell {
  row: vec4f,
  leaveAt: f32,
  level: u32,
}

fn tree_words(tree: u32, first: u32, i: u32) -> u32 {
  return bitcast<vec4u>(volume_store[tree + first + (i >> 2u)])[i & 3u];
}

// source: Kay and Kajiya (1986), the far slab planes of a box from a point inside it.
fn tree_leave(lo: vec3f, edge: f32, o: vec3f, d: vec3f) -> f32 {
  let along = select(d, vec3f(1e-12), abs(d) < vec3f(1e-12));
  let t = (select(lo, lo + edge, along > vec3f(0.0)) - o) / along;
  return min(t.x, min(t.y, t.z));
}

fn tree_cell(tree: u32, o: vec3f, d: vec3f, at: f32) -> TreeCell {
  let root = volume_store[tree + TREE_CHIP_ROOT];
  let size = bitcast<vec4u>(volume_store[tree + TREE_CHIP_SIZE]);
  var edge = root.w;
  let past = max(1e-6 * edge, 4e-7 * at);
  let p = o + d * (at + past);
  let i = clamp(vec3i(floor((p - root.xyz) / edge)), vec3i(0), vec3i(size.xyz) - 1);
  var lo = root.xyz + vec3f(i) * edge;
  var n = u32(i.x) + size.x * (u32(i.y) + size.y * u32(i.z));
  var level = 0u;
  for (; level < TREE_LEVELS_MOST; level++) {
    let child = bitcast<u32>(volume_store[tree + size.w + n].x);
    if (child == 0u) { break; }
    edge *= 0.5;
    let upper = select(vec3f(0.0), vec3f(1.0), p >= lo + edge);
    lo += upper * edge;
    n = child + u32(dot(upper, vec3f(1.0, 2.0, 4.0)));
  }
  return TreeCell(volume_store[tree + size.w + n], max(tree_leave(lo, edge, o, d), at + max(2.0 * past, 2e-3 * edge)), level);
}
