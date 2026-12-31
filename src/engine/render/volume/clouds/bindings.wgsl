@group(0) @binding(9) var<storage, read> cloudConfigs: array<vec4f>;
@group(0) @binding(10) var<storage, read> cloudPagesRaw: array<f32>;
@group(0) @binding(11) var<storage, read> cloudBillows: array<vec2u>;
@group(0) @binding(12) var<storage, read> cloudVoxRaw: array<f32>;
@group(0) @binding(13) var<storage, read> cloudFields: array<f32>;

fn cl_config(i: u32) -> vec4f { return cloudConfigs[i]; }
fn cl_billow_texel(i: u32) -> vec4f { let halves = cloudBillows[i]; return vec4f(unpack2x16float(halves.x), unpack2x16float(halves.y)); }
fn cl_page_word(i: u32) -> f32 { return cloudPagesRaw[i]; }
fn cl_vox_word(i: u32) -> f32 { return cloudVoxRaw[i]; }
fn cl_field(i: u32) -> f32 { return cloudFields[i]; }
