// The galaxy a sample lies in: its rows, dust table and shear; vertical profiles and their integrals. Part of vt-sample.wgsl.
// ------------------------------------------------------------ per-system GAMER host
var<private> vt_loaded: u32 = 0xFFFFFFFFu;
var<private> u_dust_field: DustFieldParams;
var<private> vt_sys_row: u32;

fn vt_load(sys: u32) {
  if (sys == vt_loaded) { return; }
  vt_loaded = sys;
  let r = vt_systems[sys].tables.x;
  vt_sys_row = r;
  // Field by field (the WGSL interpreter in the unit tests drops array-valued constructor args).
  u_dust_field.scale = vt_tables[r];
  u_dust_field.shape = vt_tables[r + VT_SYS_FIELD_SHAPE];
  u_dust_field.phase = vt_tables[r + VT_SYS_FIELD_PHASE];
  for (var k = 0u; k < 4u; k++) { u_dust_field.amp[k] = vt_tables[r + VT_SYS_FIELD_AMP + k]; }
  u_dust_field.gamer = vt_tables[r + VT_SYS_FIELD_GAMER];
}

// The height the pattern is told from: the accepted look (generator/index.ts) reads it above the galaxy's plane.
fn dust_mid(mid: f32) -> f32 { return select(mid, 0.0, vt_tables[vt_sys_row + VT_SYS_FIELD_PHASE].w > 0.5); }
fn dust_rise() -> f32 { return max(0.0, -vt_tables[vt_sys_row + VT_SYS_FIELD_PHASE].w); }

fn dust_tile(uvw: vec3f, lod: f32) -> vec4f {
  return textureSampleLevel(t_gamer_lut, s_vt, uvw, lod);
}

fn dust_anchor(i: u32) -> vec4f { return vt_tables[vt_sys_row + VT_SYS_ANCHOR + i]; }

// Differential-rotation backtrace (angle less the origin's, strain) at radius
// r: 16 nodes in sqrt R. Near the origin the angle comes from du and the
// distance to the knot between, never from two table angles.
fn dust_shear(r: f32, dr: f32) -> vec2f {
  let at = dust_anchor(1u);
  let seg = dust_anchor(2u);
  let u = min(sqrt(r * at.w), 15.);
  let i = min(u32(u), 14u);
  let j = i + 1u;
  let a = dust_anchor(3u + i / 4u)[i % 4u];
  let b = dust_anchor(3u + j / 4u)[j % 4u];
  // u less the origin's, held at the table's end.
  let du = min(at.w * (dr + seg.x) / max(u + at.z, 1e-30), 14. - seg.y + seg.w);
  // Measure from the origin inside its own segment, else from the knot on its side.
  let n = f32(i) - seg.y;
  var base = vec2f(0.);
  if (n > 0.) { base = vec2f(a, n - 1. + seg.w); }
  if (n < 0.) { base = vec2f(b, n + 1. - seg.z); }
  return vec2f(base.x + (b - a) * (du - base.y), .5 * u * abs(b - a));
}

// ------------------------------------------------------------ reconstruction kernels (4.2)
fn vt_sech2(d: f32, h: f32) -> f32 {
  let rate = 1.813799364 / h;
  let e = exp(-abs(d) * rate);
  return rate * e / ((1.0 + e) * (1.0 + e));
}
fn vt_gauss(d: f32, h: f32) -> f32 { return exp(-0.5 * (d / h) * (d / h)) / (2.506628275 * h); }
fn vt_expp(d: f32, h: f32) -> f32 { return exp(-abs(d) / h) / (2.0 * h); }
// Cumulative profiles, centred (from -1/2 to 1/2).
fn vt_sech2_cdf(d: f32, h: f32) -> f32 { return 0.5 * tanh(clamp(0.906899682 * d / h, -20.0, 20.0)); }
fn vt_erf(x: f32) -> f32 {
  // Abramowitz & Stegun 7.1.26 (|error| < 1.5e-7).
  let t = 1.0 / (1.0 + 0.3275911 * abs(x));
  let y = 1.0 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-x * x);
  return select(-y, y, x >= 0.0);
}
fn vt_gauss_cdf(d: f32, h: f32) -> f32 { return 0.5 * vt_erf(d / (1.414213562 * h)); }
fn vt_exp_cdf(d: f32, h: f32) -> f32 { return 0.5 * sign(d) * (1.0 - exp(-abs(d) / h)); }
// Differences cdf(db) - cdf(da) without cancellation far from the sheet, where
// both cumulative values sit near +-1/2: tanh b - tanh a = sinh(b - a) / (cosh a cosh b),
// and the exponential's tails subtract directly on one side of the sheet.
fn vt_sech2_cdf_diff(da: f32, db: f32, h: f32) -> f32 {
  let a = clamp(0.906899682 * da / h, -20.0, 20.0);
  let b = clamp(0.906899682 * db / h, -20.0, 20.0);
  // In exponentials (sinh and cosh written out): (e^D - e^-D) / ((e^a + e^-a)(e^b + e^-b)), D = b - a.
  return (exp(b - a) - exp(a - b)) / ((exp(a) + exp(-a)) * (exp(b) + exp(-b)));
}
fn vt_exp_cdf_diff(da: f32, db: f32, h: f32) -> f32 {
  if (da * db > 0.0) { return 0.5 * sign(da) * (exp(-abs(da) / h) - exp(-abs(db) / h)); }
  return vt_exp_cdf(db, h) - vt_exp_cdf(da, h);
}

fn vt_gas_row(u: f32, k: u32) -> vec4f {
  let x = clamp(u * f32(VT_GAS_TABLE) - 0.5, 0.0, f32(VT_GAS_TABLE - 1));
  let i = min(u32(floor(x)), u32(VT_GAS_TABLE - 2));
  let r = vt_sys_row + VT_SYS_HEIGHTS;
  return mix(vt_tables[r + 2u * i + k], vt_tables[r + 2u * (i + 1u) + k], x - f32(i));
}
