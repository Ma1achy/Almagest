@group(0) @binding(0) var<storage, read> given: array<u32>;
@group(0) @binding(1) var<storage, read_write> table: array<u32>;
// source: scatter.gpu.ts pieceWords, where a piece begins in each and how many words it has
@group(0) @binding(2) var<storage, read> pieces: array<vec4u>;

const PIECE_WORDS = 256;
@compute @workgroup_size(PIECE_WORDS) fn scatterWords(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) word: u32) {
  let piece = pieces[group.x];
  if (word < piece.z) { table[piece.y + word] = given[piece.x + word]; }
}
