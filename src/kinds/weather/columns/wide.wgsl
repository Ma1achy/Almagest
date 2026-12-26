// The clear table's wider levels (blocks of 32 and 128 texels), then every block joined with the eight round it: the rest of `Page::bound` of kinds/weather/core/src/clouds.rs.
struct Table { size: u32, raw: u32, to: u32, level: u32 }      // texels a side; first number of the raw table and of the joined one
@group(0) @binding(0) var<uniform> table: Table;
@group(0) @binding(1) var<storage, read_write> raw: array<f32>;
@group(0) @binding(2) var<storage, read_write> spans: array<f32>;
fn side(l: u32) -> u32 { return table.size / (8u << (2u * l)) + 1u; }
fn base(l: u32) -> u32 { var o = 0u; for (var i = 0u; i < l; i++) { o += side(i) * side(i) * 8u; } return o; }
const NOTHING = array<f32, 8>(1e9, -1e9, 1e9, -1e9, 1e9, -1e9, 1e9, -1e9);
// Blocks past the last whole one hold nothing until a tile writes them.
@compute @workgroup_size(64) fn empty(@builtin(global_invocation_id) g: vec3u) { let i = (g.y * 4096u + g.x) * 8u; if (i + 7u >= base(3u)) { return; } var no = NOTHING; for (var k = 0u; k < 8u; k++) { raw[table.raw + i + k] = no[k]; } }
@compute @workgroup_size(8, 8) fn wider(@builtin(global_invocation_id) g: vec3u) {
  let l = table.level; let m = side(l); if (g.x >= m || g.y >= m) { return; } let n = side(l - 1u); let from_ = table.raw + base(l - 1u); var q = NOTHING;
  for (var j = g.y * 4u; j < min(g.y * 4u + 4u, n); j++) { for (var i = g.x * 4u; i < min(g.x * 4u + 4u, n); i++) { for (var k = 0u; k < 4u; k++) { let o = from_ + (j * n + i) * 8u + 2u * k; q[2u * k] = min(q[2u * k], raw[o]); q[2u * k + 1u] = max(q[2u * k + 1u], raw[o + 1u]); } } }
  for (var k = 0u; k < 8u; k++) { raw[table.raw + base(l) + (g.y * m + g.x) * 8u + k] = q[k]; }
}
@compute @workgroup_size(8, 8) fn join(@builtin(global_invocation_id) g: vec3u) {
  let l = table.level; let m = side(l); if (g.x >= m || g.y >= m) { return; } let b = base(l); var q = NOTHING;
  for (var j = max(g.y, 1u) - 1u; j < min(g.y + 2u, m); j++) { for (var i = max(g.x, 1u) - 1u; i < min(g.x + 2u, m); i++) { for (var k = 0u; k < 4u; k++) { let o = table.raw + b + (j * m + i) * 8u + 2u * k; q[2u * k] = min(q[2u * k], raw[o]); q[2u * k + 1u] = max(q[2u * k + 1u], raw[o + 1u]); } } }
  for (var k = 0u; k < 8u; k++) { spans[table.to + b + (g.y * m + g.x) * 8u + k] = q[k]; }
}
