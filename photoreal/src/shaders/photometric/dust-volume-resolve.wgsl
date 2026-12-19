// #import ./dust-volume-common.wgsl
// #import ./stellar-field.wgsl

// Resolve one stellar level (coarsest first). G = this level's own packets
// plus the coarser levels' G pulled down: every packet too large for a
// finer level. The level stores G plus the finer packets deposited here
// at this resolution, plus the analytic stellar density, so each level
// holds the whole field (the march's dv_aux and illuminate read it). gba = emissivity (scaled by
// clip.cfg.z). Dust and gas are fields in the brick tree.

@group(0) @binding(0) var<uniform> clip: DustClip;
@group(0) @binding(1) var<uniform> level: vec4<u32>;
@group(0) @binding(2) var<storage, read> accum: array<u32>;
@group(0) @binding(3) var t_coarse: texture_3d<f32>;
@group(0) @binding(4) var s_coarse: sampler;
@group(0) @binding(7) var<storage, read> peak: array<u32, 32>;
@group(0) @binding(8) var out_g: texture_storage_3d<rgba16float, write>;
@group(0) @binding(10) var out_level_b: texture_storage_3d<rgba16float, write>;

@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) gid_h: vec3<u32>) {
  // One z half of the level (level.y = its first slice); the accumulator
  // holds that half only.
  if (gid_h.x >= DV_N || gid_h.y >= DV_N || gid_h.z >= DV_NZ / 2u) { return; }
  let gid = gid_h + vec3<u32>(0u, 0u, level.y);
  let l = level.x;
  let b = dv_grid(l, true);
  let i = dv_index(gid_h.x, gid_h.y, gid_h.z) * 16u;
  // Emission counts back to emissivity (per scene unit^3), then to this
  // level's storage scale (DV_EMIT_STORE).
  let n = u32(clip.cfg.x);
  let vox_vol = b.w * b.w * b.w * dv_aspect(l, true);
  let e_unit = bitcast<f32>(peak[l]) / DV_EMIT_COUNTS / vox_vol * clip.cfg.z;
  var e_max = 12. * bitcast<f32>(peak[7]);
  for (var k = l; k < n; k++) {
    let w = clip.lv[k].w;
    e_max = max(e_max, bitcast<f32>(peak[k]) / (w * w * w * dv_aspect(k, true)));
  }
  let store = DV_EMIT_STORE / max(e_max, 1e-30);
  // The coarser level's own storage scale (its maximum excludes this level).
  var e_max_c = 12. * bitcast<f32>(peak[7]);
  for (var k = l + 1u; k < n; k++) {
    let w = clip.lv[k].w;
    e_max_c = max(e_max_c, bitcast<f32>(peak[k]) / (w * w * w * dv_aspect(k, true)));
  }
  let from_coarse = vec4<f32>(1.0, vec3<f32>(store * max(e_max_c, 1e-30) / DV_EMIT_STORE));
  let scale = vec4<f32>(1.0 / DV_FIXED, vec3<f32>(e_unit * store));
  var v = vec4<f32>(f32(accum[i]), f32(accum[i + 1u]), f32(accum[i + 2u]), f32(accum[i + 3u])) * scale;
  let fine = vec4<f32>(f32(accum[i + 8u]), f32(accum[i + 9u]), f32(accum[i + 10u]), f32(accum[i + 11u])) * scale;
  if (l + 1u < n) {
    let p = b.xyz + (vec3<f32>(gid) + 0.5) * dv_cell(l, true);
    let u = dv_coords(l + 1u, p, true);
    if (all(u >= vec3<f32>(0.0)) && all(u <= vec3<f32>(1.0))) {
      v += textureSampleLevel(t_coarse, s_coarse, u, 0.0) * from_coarse;
    }
  }
  textureStore(out_g, vec3<i32>(gid), min(v, vec4<f32>(60000.0)));
  // Isotropic starlight: the level the march (dv_aux) and illuminate read.
  let point = b.xyz + (vec3f(gid) + 0.5) * dv_cell(l, true);
  v += vec4f(0, stellar_density(point, b.w, dv_cell(l, true).z) * store);
  textureStore(out_level_b, vec3i(gid), min(v + fine, vec4f(60000)));
}
