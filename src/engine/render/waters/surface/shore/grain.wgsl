// source: makers/land/waters/shore/grain.ts, four patterns of noise at once, read from a texture that joins at every border; a texel stands at the corner of its cell and not half a texel in
@group(0) @binding(9) var shoreGrains: texture_3d<f32>;
@group(0) @binding(10) var grainSampler: sampler;
fn shore_grain(p: vec3f) -> vec4f { return textureSampleLevel(shoreGrains, grainSampler, p / GRAIN_CELLS + 0.5 / GRAIN_TEXELS, 0.0); }
