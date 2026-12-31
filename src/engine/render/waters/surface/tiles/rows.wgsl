// source: OURS, a tile of waves read from the rows that octaves.ts lays, for a program that has no room for a texture
const WAVE_CELLS = 64u;
fn wave_read(t: WaveTile, at: vec2f, level: u32, row: u32) -> vec4f {
  let n = WAVE_CELLS >> level;
  let first = t.first + t.rows * ((4u * (WAVE_CELLS * WAVE_CELLS - n * n)) / 3u) + row;
  let texel = fract(at) * f32(n) - (0.5 - 0.5 / f32(1u << level));
  let low = floor(texel);
  let f = texel - low;
  let a = vec2u(vec2i(low) & vec2i(i32(n) - 1));
  let c = (a + 1u) & vec2u(n - 1u);
  return mix(mix(wave_row(first + t.rows * (a.y * n + a.x)), wave_row(first + t.rows * (a.y * n + c.x)), f.x),
    mix(wave_row(first + t.rows * (c.y * n + a.x)), wave_row(first + t.rows * (c.y * n + c.x)), f.x), f.y);
}
fn wave_look(t: WaveTile, at: vec2f, lod: f32, row: u32) -> vec4f {
  // source: OURS, a level stands alone near its own size, and two share a place only midway
  let between = smoothstep(0.3, 0.7, fract(lod));
  var r = vec4f(0.0);
  for (var i = 0u; i < 2u; i++) {
    let share = abs(f32(1u - i) - between);
    if (share > 0.0) { r += share * wave_read(t, at, u32(lod) + i, row); }
  }
  return r;
}
