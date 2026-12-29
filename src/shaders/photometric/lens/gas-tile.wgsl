// The structure of the gas round a hole (relativity study, gas.py: _tile): threads, clumps and sheets in the gas's own sheared labels, turns and 3.2 ln r. Wraps both ways. Two half floats a word, behind the plunge table;
// then four copies, each half as wide. After passes.wgsl, whose noise it is.
struct Tile { first: u32, count: u32, level: u32, head: u32, seed: i32, mean: f32, pad: vec2f }
@group(0) @binding(0) var<uniform> tile: Tile;
@group(0) @binding(1) var<storage, read_write> store: array<u32>;
const TILE_A = 1024u; const TILE_Y = 1536u; const TILE_U = 9u;
fn tile_at(i: u32, j: u32, k: u32) -> f32 {
  let A = (f32(i) + 0.5) / f32(TILE_A); let y0 = (f32(j) + 0.5) / f32(TILE_Y) * 12.0; let far = 0.14 * 12.0; let u = (f32(k) / f32(TILE_U - 1u) - 0.5) * 8.0; let s = tile.seed; var v = 0.0; let two = select(1u, 2u, y0 < far);
  for (var q = 0u; q < two; q++) {
    let y = y0 + f32(q) * 12.0; let w = select(select(1.0 - y0 / far, y0 / far, q == 0u), 1.0, two == 1u);
    let g1 = sn_wrapped(vec3f(A * 3.0, y * 1.3, 0.15 * u), s, 3); let wx = A + 0.035 * g1; let wy = y + 0.22 * sn_wrapped(vec3f(A * 4.0, y * 2.1, 4.0), s + 3, 4);
    let big = sn_fbm(vec3f(wx * 5.0, wy * 1.6, 0.2 * u), s + 5, 4.0, 0.62, 5); let th = sn_ridge(vec3f(wx * 9.0, wy * 3.1, 0.35 * u), s + 11, 6, 0.70, 9); let th2 = sn_ridge(vec3f(wx * 6.0, wy * 9.0, 0.25 * u + 3.0), s + 31, 6, 0.74, 6); let fine = sn_fbm(vec3f(wx * 22.0, wy * 11.0, 0.8 * u), s + 19, 5.0, 0.68, 22);
    v += w * exp(0.60 * big + 0.40 * fine - 0.5) * (0.05 + 2.0 * pow(th, 2.4) + 2.2 * pow(th2, 2.6));
  }
  return v / tile.mean;
}
@compute @workgroup_size(64) fn tile_main(@builtin(global_invocation_id) id: vec3u) {
  let w = tile.first + id.x; if (id.x >= tile.count) { return; } let o = 2u * w; let i = o % TILE_A; let j = (o / TILE_A) % TILE_Y; let k = o / (TILE_A * TILE_Y); store[tile.head + w] = pack2x16float(vec2f(tile_at(i, j, k), tile_at(i + 1u, j, k)));
}
fn stored(o: u32) -> f32 { let w = unpack2x16float(store[tile.head + (o >> 1u)]); return select(w.x, w.y, (o & 1u) == 1u); }
// Level `level` from the one before it.
@compute @workgroup_size(64) fn half_main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= tile.count) { return; } let w = tile.first + id.x; var from_ = 0u; var a = TILE_A; var h = TILE_Y; for (var q = 1u; q < tile.level; q++) { from_ += TILE_U * a * h; a /= 2u; h /= 2u; } let to = from_ + TILE_U * a * h; let na = a / 2u; let nh = h / 2u; let o = 2u * w; let i = o % na; let j = (o / na) % nh; let k = o / (na * nh); var v = vec2f(0.0);
  for (var e = 0u; e < 2u; e++) { let b = from_ + (k * h + 2u * j) * a + 2u * (i + e); v[e] = 0.25 * (stored(b) + stored(b + 1u) + stored(b + a) + stored(b + a + 1u)); } store[tile.head + (to >> 1u) + w] = pack2x16float(v);
}
