// source: OURS, a tile of waves read from a texture with all its levels, whose first texel stands at the corner of the tile and not half a texel in
const WAVE_CELLS = 64u;
@group(0) @binding(7) var waveSheets: texture_2d_array<f32>;
@group(0) @binding(8) var waveSampler: sampler;
fn wave_look(t: WaveTile, at: vec2f, lod: f32, row: u32) -> vec4f {
  return textureSampleLevel(waveSheets, waveSampler, at + 0.5 / f32(WAVE_CELLS), 4u * t.kind + row, lod);
}
