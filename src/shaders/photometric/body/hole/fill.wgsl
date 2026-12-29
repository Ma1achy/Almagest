// Fills the store of the gas: one slice of `FILL.w` rows of y, half floats in a buffer, copied to the texture.
struct Fill { cells: vec3u, slice: u32, row: u32, first: u32, stride: u32, pad: u32 }
@group(0) @binding(8) var<uniform> fill: Fill;
@group(0) @binding(9) var<storage, read_write> made: array<u32>;
@compute @workgroup_size(4, 4, 4)
fn store_fill(@builtin(global_invocation_id) g: vec3u) {
  let y = g.y + fill.first; if (2u * g.x >= fill.cells.x || g.y >= fill.slice || y >= fill.cells.y || g.z >= fill.cells.z) { return; } let half = 0.5 / vec3f(fill.cells);
  let a = hole_disc_fill(fill.row, (vec3f(f32(2u * g.x), f32(y), f32(g.z)) + 0.5) * 2.0 * half, half).x; let b = hole_disc_fill(fill.row, (vec3f(f32(2u * g.x + 1u), f32(y), f32(g.z)) + 0.5) * 2.0 * half, half).x;
  made[(g.z * fill.slice + g.y) * fill.stride + g.x] = pack2x16float(vec2f(a, b));
}
