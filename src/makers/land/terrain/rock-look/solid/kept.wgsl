// What one ray asks again and again: the corners of the wide cells of the smooth noises, and which blocks stand.
// source: ESTIMATE, as many rows as a ray has noises and blocks at once. Fewer change no number, only the work; with none the plain functions of noise.wgsl and blocks/placement.wgsl do
const KEPT_CELLS = 32u;
const KEPT_BLOCKS = 32u;
var<private> keptCell: array<vec4i, KEPT_CELLS>;
var<private> keptCorner: array<array<u32, 8>, KEPT_CELLS>;
var<private> keptBlock: array<u32, KEPT_BLOCKS>;
var<private> keptState: array<f32, KEPT_BLOCKS>;

fn rock_corners(x: i32, y: i32, z: i32, seed: u32, crag: bool) -> array<u32, 8> {
  // each noise of the rock has its own seed, and with it its own row; a lattice and its seed make the name of a cell
  let name = vec4i(x, y, z, i32(2u * seed + select(1u, 2u, crag)));
  let row = (seed * 7u) % KEPT_CELLS;
  if (any(keptCell[row] != name)) {
    keptCell[row] = name;
    for (var c = 0; c < 8; c++) {
      let at = vec3i(x + (c & 1), y + ((c >> 1u) & 1), z + (c >> 2u));
      if (crag) { keptCorner[row][c] = crag_hash(at.x, at.y, at.z, seed); } else { keptCorner[row][c] = rock_hash3(at.x, at.y, at.z, seed); }
    }
  }
  return keptCorner[row];
}

fn rock_block_known(id: u32) -> f32 {
  return select(0.0, keptState[id % KEPT_BLOCKS], keptBlock[id % KEPT_BLOCKS] == id);
}

fn rock_block_keep(id: u32, state: f32) -> f32 {
  keptBlock[id % KEPT_BLOCKS] = id;
  keptState[id % KEPT_BLOCKS] = state;
  return state;
}

// Another page has another outline, and with it other blocks.
fn forgetBlocks() {
  for (var i = 0u; i < KEPT_BLOCKS; i++) { keptState[i] = 0.0; }
}
