// The dust's own light, the galaxy the ray is in, and Light: one triple of bands, or one for each filter layer. Part of dust-volume-march.wgsl.
// ------------------------------------------------------------ the dust's own light
// Scattered starlight and dust infrared per unit kappa_V toward the eye, in
// the frame's bands, for every galaxy (engine/volume/shaders/starlight.wgsl toward_eye).
@group(0) @binding(32) var t_eye_light: texture_3d<f32>;
var<private> m_eye: vec3f;
var<private> m_dir: vec3f;
// What H II regions add to the light on the dust round them (region_froxel).
@group(0) @binding(34) var t_froxel: texture_3d<f32>;
@group(0) @binding(35) var out_froxel: texture_storage_3d<rgba16float, write>;
fn dv_table_light(sys: u32, pl: vec3f) -> Light {
  return l_table(sfe_uvw(sys, pl)) * (1.0 / sfe_flatten(pl));
}
// At march units t. Every galaxy's table holds the light of all of them, but
// is fine only along its own dust layer. So where galaxies overlap the tables
// are averaged, each by the dust its galaxy is likely to have at the point.
fn dv_star_light(t: f32) -> Light {
  let p = m_eye + m_dir * t;
  if (vt_frame.epoch.z < 2u) { return dv_table_light(0u, vt_to_local(0u, p)); }
  var sum = l_zero();
  var total = 0.0;
  for (var s = 0u; s < vt_frame.epoch.z; s++) {
    let q = vt_to_local(s, p);
    let w = sfe_share(s, q);
    if (w > 0.0) { sum += dv_table_light(s, q) * w; total += w; }
  }
  return sum * (1.0 / max(total, 1e-30));
}
// The starlight table is smooth over an H II region; the regions' own part comes on top.
fn dv_dust_light(t: f32) -> Light {
  dv_region(t);
  return l_floor0(dv_star_light(t) + dv_near);
}

// The same for a marched step's dust. The table is the light in evenly spread dust; a strand lies in its own shade
// and the gaps between strands are lit from all round, the more the deeper the layer: (density / mean)^-e,
// e = .053 (k tau_V)^.75 with tau_V the layer's mean depth face-on. A fit within a tenth (rms) to a Monte Carlo of this
// noise in slabs of depth 1, 2.5 and 5 in B and R (DESIGN 13). Closed columns have no strands.
var<private> m_deep: f32;        // .053 tau_V^.75
var<private> m_shade: vec3f;     // k^.75
fn dv_step_light(t: f32) -> Light {
  let j = dv_dust_light(t);
  return l_mul(j, l_attn(l_each(m_shade), log(max(vt_strand, 0.05)) * m_deep, 60.0));
}

// Light of the last closed-form column (vt_col). Its dust is lit where it lies: a step
// is far longer than the sheet is thick, so any other point of it is lit differently.
// The gas shines too, as in the marched steps: a step's method must not show.
fn dv_col_light(stars_on: bool) -> Light {
  var j = l_zero();
  if (stars_on) { j = dv_gas_light(vt_col.neb, select(vt_col.t_halo, vt_col.t_disc, vt_col.disc > 0.0)); }
  if (obs.flux_cfg.w <= 0.0 && obs.counts_pad.z != 2u) { return j; }
  if (vt_col.disc > 0.0) { j += dv_dust_light(vt_col.t_disc) * vt_col.disc; }
  if (vt_col.halo > 0.0) { j += dv_dust_light(vt_col.t_halo) * vt_col.halo; }
  return j;
}
// Light of a named cloud where the ray passes nearest its centre: its dust scatters and glows like any
// other dust, and its atomic hydrogen has its line.
fn dv_hit_light(h: VtMarchHit, stars_on: bool) -> Light {
  var j = l_zero();
  if (stars_on && h.hi > 0.0) { j = dv_gas_light(vec3f(0.0, 0.0, h.hi), h.t); }
  if (obs.flux_cfg.w > 0.0 || obs.counts_pad.z == 2u) {
    // The table is the light round the cloud; its inside is in its own shade. A Gaussian cloud in an even field
    // (Monte Carlo, albedo .67, g .54) sends out .84 .76 .56 .34 of unweakened single scattering at depths 1 2 4 8
    // through its centre: the mean of exp(-x) along a third of the depth, .85 .73 .55 .35.
    let shade = l_self(l_ext(), h.val / 3.0, l_attn(l_ext(), h.val / 3.0, 60.0));
    j += l_mul(shade, dv_dust_light(h.t)) * h.val;
  }
  if (stars_on) { j += m_neb_high * h.lines.x + m_neb_h * h.lines.y + m_neb_low * h.lines.z + m_neb_rim * h.lines.w + m_neb_young * h.stars; }
  return j;
}
// Column-weighted depth of that dust (t where the column is empty).
fn dv_col_t(t: f32) -> f32 {
  let c = vt_col.disc + vt_col.halo;
  return select(t, (vt_col.t_disc * vt_col.disc + vt_col.t_halo * vt_col.halo) / max(c, 1e-30), c > 0.0);
}

// ------------------------------------------------------------ the galaxy the ray is in
// Each galaxy has its own redshift, and so its own opacity, scattering and spectra in the picture's bands
// (layout.ts, rows 169 on). They are read when a span opens in another galaxy, never per sample. Galaxies whose
// dust shares a span lie together in space: the span's first one speaks for them.
var<private> m_sys: u32 = 0xFFFFFFFFu;
var<private> m_ext: vec3f;
// l_nebula_of 0 to 3 and l_rim_of of this galaxy: high ions, hydrogen, [N II], young stars; [S II] with [O I].
var<private> m_neb_high: Light;
var<private> m_neb_h: Light;
var<private> m_neb_low: Light;
var<private> m_neb_young: Light;
var<private> m_neb_rim: Light;
fn m_enter(sys: u32) {
  if (sys == m_sys) { return; }
  m_sys = sys;
  m_ext = vt_band(sys, VT_BAND_EXT).xyz;
  m_shade = pow(m_ext, vec3f(0.75));
  gas_hii = l_peak(32u * sys);
  gas_dig = l_peak(32u * sys + 3u);
  gas_hi = l_each(vt_band(sys, VT_BAND_LINE).yzw);
  m_neb_high = l_nebula_of(0u);
  m_neb_h = l_nebula_of(1u);
  m_neb_low = l_nebula_of(2u);
  m_neb_young = l_nebula_of(3u);
  m_neb_rim = l_rim_of();
}
// Opacity of this galaxy, and the least and the greatest of them all.
fn l_ext() -> Light { return l_each(m_ext); }
fn l_ext_least() -> Light { return l_each(vt_tables[VT_FRAME_EXT_LEAST].xyz); }
fn l_ext_most() -> Light { return l_each(vt_tables[VT_FRAME_EXT_MOST].xyz); }

// #light-layers begin reads
fn l_each(a: vec3f) -> Light { return a; } // the same in every layer
fn l_table(uvw: vec3f) -> Light { let t = textureSampleLevel(t_eye_light, s_lv, uvw, 0.0); m_deep = t.w; return t.xyz; }
fn l_froxel(uvw: vec3f) -> Light { let f = textureSampleLevel(t_froxel, s_lv, uvw, 0.0); dv_ion = f.w; return f.xyz; }
fn l_cluster(tag: u32) -> Light { return cluster_sed[2u * tag].xyz; }
// Of the galaxy the ray is in, per 1e6 Lsun r: its regions' three line groups (0-2) and its young stars (3).
fn l_nebula_of(i: u32) -> Light { return vt_tables[vt_systems[m_sys].tables.x + VT_SYS_COLOUR + i].xyz; }
// ... and the lines of the last of the light, [S II] and [O I].
fn l_rim_of() -> Light { let r = vt_systems[m_sys].tables.x + VT_SYS_COLOUR; return vec3f(vt_tables[r].w, vt_tables[r + 1u].w, vt_tables[r + 2u].w); }
// 1 in a layer whose filter's band table has this number, else 0 (renderer.ts: the last number of the colour rows).
fn l_block(b: u32) -> Light { return vec3f(select(0.0, 1.0, u32(vt_tables[vt_systems[m_sys].tables.x + VT_SYS_COLOUR + 3u].w) == b)); }
fn l_mix(a: Light, b: Light, u: f32) -> Light { return mix(a, b, u); }
fn l_dust_ir(p_abs: f32, power: f32, q_pah: f32) -> Light { return dust_ir_emit3(m_sys, p_abs, power, q_pah); }
// Componentwise operations.
fn l_any(a: Light) -> bool { return any(a != vec3f(0.0)); }
fn l_lo(a: Light) -> f32 { return b_lo(a); }
fn l_hi(a: Light) -> f32 { return b_hi(a); }
fn l_attn(k: Light, x: f32, cap: f32) -> Light { return b_attn(k, x, cap); }
fn l_self(k: Light, x: f32, step_t: Light) -> Light { return b_self(k * x, step_t); }
fn l_floor0(a: Light) -> Light { return max(a, vec3f(0.0)); }
fn l_share(a: Light, b: Light) -> Light { return a / b_floor(b); }
// The display's own bands (the last layer), and its output.
fn l_show(a: Light) -> vec3f { return a; }
fn l_store(at: vec2<i32>, shown: vec4f, light: Light) { textureStore(out_t, at, shown); }
// #light-layers end
fn b_lo(a: vec3f) -> f32 { return min(a.x, min(a.y, a.z)); }
fn b_hi(a: vec3f) -> f32 { return max(a.x, max(a.y, a.z)); }
fn b_phase(g: vec3f, mu: f32) -> vec3f {
  return (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * mu, vec3f(1e-3)), vec3f(1.5));
}
// Phase function of this galaxy's dust, times 4 pi, and its albedo.
fn l_phase(mu: f32) -> Light { return l_each(b_phase(vt_band(m_sys, VT_BAND_PHASE).xyz, mu)); }
fn l_albedo() -> Light { return l_each(vt_band(m_sys, VT_BAND_ALBEDO).xyz); }
fn b_floor(a: vec3f) -> vec3f { return max(a, vec3f(1e-30)); }
// Transmittance of column x.
fn b_attn(k: vec3f, x: f32, cap: f32) -> vec3f { return exp(-min(k * x, vec3f(cap))); }
// Mean transmittance inside an interval of optical depth x; step_t = exp(-x).
fn b_self(x: vec3f, step_t: vec3f) -> vec3f {
  let small = vec3f(1.0) - 0.5 * x + (x * x) * 0.16666667;
  let safe_x = max(x, vec3f(1e-4));
  return select((vec3f(1.0) - step_t) / safe_x, small, x < vec3f(1e-3));
}
// Light of the gas per unit length (or over a column): x recombination, y diffuse, z neutral hydrogen's line.
// At march units t: the thin gas shines by the ionising light there (dv_ion).
fn dv_gas_light(neb: vec3f, t: f32) -> Light { dv_region(t); return neb.x * gas_hii + (neb.y * dv_ion) * gas_dig + neb.z * gas_hi; }
