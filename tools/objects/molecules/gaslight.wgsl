// Gas light read from sheets. OUTLINE of the engine side, checked against sheets.py by wgsl_check.mjs.
// One 3D texture per object: x = slanted held coordinate, y = log10 density, z = blocks of (third axis, spread) layers.
// Texel: sqrt(light / scale) for three bands in rgb; a = sqrt of the free-free share, or an absorption sheet.
struct Sheet {
  lo: vec2f, inv: vec2f,          // coordinates to texels
  size: vec2f, rows: f32, spreads: f32,
  scale: vec4f,                   // light at texel value 1, per driver
  spread_inv: f32, _p0: f32, _p1: f32, _p2: f32,
}
@group(0) @binding(0) var<uniform> sheet: Sheet;
@group(0) @binding(1) var t_sheet: texture_3d<f32>;
@group(0) @binding(2) var s_linear: sampler;

// Light per cm3 of gas whose clumps share a radiation field. field = log10(ionising flux), lognH = log10 of the MEAN density,
// row = where in the third axis (hardness), s2 = variance of ln n inside the sample.
fn gas_light(field: f32, lognH: f32, row: f32, s2: f32) -> vec3f {
  let xy = clamp((vec2f(field - lognH - 10.476821, lognH) - sheet.lo) * sheet.inv, vec2f(0.0), sheet.size - 1.0) + 0.5;
  let k = clamp(s2 * sheet.spread_inv, 0.0, sheet.spreads - 1.0);
  let k0 = min(floor(k), max(sheet.spreads - 2.0, 0.0));
  // Rows are neighbours in z, so one hardware read blends them; spreads need a second read only where clumps are unresolved.
  let z = clamp(row, 0.0, sheet.rows - 1.0) + 0.5;
  let d = vec3f(sheet.size, sheet.rows * sheet.spreads);
  var v = textureSampleLevel(t_sheet, s_linear, vec3f(xy, z + k0 * sheet.rows) / d, 0.0).rgb;
  if (k > k0) { v = mix(v, textureSampleLevel(t_sheet, s_linear, vec3f(xy, z + (k0 + 1.0) * sheet.rows) / d, 0.0).rgb, k - k0); }
  // n^2 and the clumping stay in 32 bits: 10^(2 log n) overflows 16 bits.
  return v * v * sheet.scale.rgb * exp2(6.6438562 * lognH + 1.4426950 * s2);
}

// Rebuild after a filter, redshift or exposure-band change: one dispatch over the sheet's texels.
// lines: sqrt-coded f16 pairs, [texel][line]; weight: vec4 per line (rgb filter weights at the shifted wavelength).
@group(1) @binding(0) var<storage, read> lines: array<u32>;
@group(1) @binding(1) var<storage, read> weight: array<vec4f>;
@group(1) @binding(2) var t_out: texture_storage_3d<rgba16float, write>;
struct Build { dims: vec4u, scale: vec4f }
@group(1) @binding(3) var<uniform> build: Build;           // dims.w: number of lines with any weight
@compute @workgroup_size(4, 4, 4)
fn rebuild(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= build.dims.xyz)) { return; }
  let n = build.dims.w;
  let base = (id.x + build.dims.x * (id.y + build.dims.y * id.z)) * ((n + 1u) / 2u);
  var sum = vec3f(0.0);
  for (var l = 0u; l < n; l++) {
    let pair = unpack2x16float(lines[base + l / 2u]);
    let q = select(pair.x, pair.y, (l & 1u) == 1u);
    sum += q * q * weight[l].rgb;
  }
  textureStore(t_out, id, vec4f(sqrt(sum / build.scale.rgb), 1.0));
}

// Dense bands: share of light passed by a column N in three bands, each a sum of three exponentials (k, weight).
struct Band3 { k0: vec4f, k1: vec4f, k2: vec4f, w0: vec4f, w1: vec4f, w2: vec4f }
fn band_pass(b: Band3, N: f32) -> vec3f { return b.w0.rgb * exp(-b.k0.rgb * N) + b.w1.rgb * exp(-b.k1.rgb * N) + b.w2.rgb * exp(-b.k2.rgb * N); }
