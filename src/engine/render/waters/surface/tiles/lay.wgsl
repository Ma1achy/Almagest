// source: OURS, the rows of octaves.ts laid into the levels of a texture, four sheets a tile
const WAVE_CELLS = 64u;
struct Lay { waves: u32, level: u32 }
@group(0) @binding(0) var<uniform> lay: Lay;
@group(0) @binding(1) var<storage, read> volume_store: array<vec4f>;
@group(0) @binding(2) var sheets: texture_storage_2d_array<rgba16float, write>;

@compute @workgroup_size(8, 8) fn layWaves(@builtin(global_invocation_id) id: vec3u) {
  let n = WAVE_CELLS >> lay.level;
  let tile = volume_store[lay.waves + id.z / 4u];
  let rows = u32(tile.y);
  let row = id.z % 4u;
  if (max(id.x, id.y) >= n || tile.x == 0.0 || row >= rows) { return; }
  let first = lay.waves + u32(tile.x) + rows * ((4u * (WAVE_CELLS * WAVE_CELLS - n * n)) / 3u) + row;
  textureStore(sheets, id.xy, id.z, volume_store[first + rows * (id.y * n + id.x)]);
}
