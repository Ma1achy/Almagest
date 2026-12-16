// #import ./dust-volume-common.wgsl
// #import ./stellar-field.wgsl

// Resolve one clipmap level (coarsest first). G = this level's own packets
// plus the coarser levels' G pulled down: every packet too large for a
// finer level. The level stores G plus the finer packets deposited here
// at this resolution, so each level holds the whole field.
// r = kappa_V (per scene unit), gba = emissivity (scaled by clip.cfg.z).
// The second texture holds the scattered light's direction moment F (rgb,
// signed) and luminance S (a), at the emissivity's scale.

@group(0) @binding(0) var<uniform> clip: DustClip;
@group(0) @binding(1) var<uniform> level: vec4<u32>;
@group(0) @binding(2) var<storage, read> accum: array<u32>;
@group(0) @binding(3) var t_coarse: texture_3d<f32>;
@group(0) @binding(4) var s_coarse: sampler;
@group(0) @binding(5) var out_level: texture_storage_3d<rgba16float, write>;
@group(0) @binding(6) var<storage, read_write> occupancy: array<u32>;
@group(0) @binding(7) var<storage, read> peak: array<u32, 32>;
@group(0) @binding(8) var out_g: texture_storage_3d<rgba16float, write>;
@group(0) @binding(9) var t_coarse_b: texture_3d<f32>;
@group(0) @binding(10) var out_level_b: texture_storage_3d<rgba16float, write>;
@group(0) @binding(11) var out_g_b: texture_storage_3d<rgba16float, write>;

// Signed counts (two's complement sums of the deposit's atomics).
fn moment(i: u32) -> vec4<f32> {
  return vec4<f32>(f32(bitcast<i32>(accum[i])), f32(bitcast<i32>(accum[i + 1u])),
    f32(bitcast<i32>(accum[i + 2u])), f32(bitcast<i32>(accum[i + 3u])));
}

@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) gid_h: vec3<u32>) {
  // One z half of the level (level.y = its first slice); the accumulator
  // holds that half only.
  if (gid_h.x >= DV_N || gid_h.y >= DV_N || gid_h.z >= DV_NZ / 2u) { return; }
  let gid = gid_h + vec3<u32>(0u, 0u, level.y);
  let l = level.x;
  let stars = level.z != 0u;
  let b = dv_grid(l, stars);
  let i = dv_index(gid_h.x, gid_h.y, gid_h.z) * 16u;
  // Emission counts back to emissivity (per scene unit^3), then to this
  // level's storage scale (DV_EMIT_STORE).
  let n = u32(clip.cfg.x);
  let vox_vol = b.w * b.w * b.w * dv_aspect(l, stars);
  let e_unit = bitcast<f32>(peak[l]) / DV_EMIT_COUNTS / vox_vol * clip.cfg.z;
  var e_max = select(0., 12. * bitcast<f32>(peak[7]), stars);
  for (var k = l; k < n; k++) {
    let w = clip.lv[k].w;
    e_max = max(e_max, bitcast<f32>(peak[k]) / (w * w * w * dv_aspect(k, stars)));
  }
  let store = DV_EMIT_STORE / max(e_max, 1e-30);
  // The coarser level's own storage scale (its maximum excludes this level).
  var e_max_c = select(0., 12. * bitcast<f32>(peak[7]), stars);
  for (var k = l + 1u; k < n; k++) {
    let w = clip.lv[k].w;
    e_max_c = max(e_max_c, bitcast<f32>(peak[k]) / (w * w * w * dv_aspect(k, stars)));
  }
  let from_coarse = vec4<f32>(1.0, vec3<f32>(store * max(e_max_c, 1e-30) / DV_EMIT_STORE));
  let scale = vec4<f32>(1.0 / DV_FIXED, vec3<f32>(e_unit * store));
  var v = vec4<f32>(f32(accum[i]), f32(accum[i + 1u]), f32(accum[i + 2u]), f32(accum[i + 3u])) * scale;
  let fine = vec4<f32>(f32(accum[i + 8u]), f32(accum[i + 9u]), f32(accum[i + 10u]), f32(accum[i + 11u])) * scale;
  let m_scale = scale.y;
  var m = moment(i + 4u) * m_scale;
  let m_fine = moment(i + 12u) * m_scale;
  if (l + 1u < n) {
    let p = b.xyz + (vec3<f32>(gid) + 0.5) * dv_cell(l, stars);
    let u = dv_coords(l + 1u, p, stars);
    if (all(u >= vec3<f32>(0.0)) && all(u <= vec3<f32>(1.0))) {
      v += textureSampleLevel(t_coarse, s_coarse, u, 0.0) * from_coarse;
      m += textureSampleLevel(t_coarse_b, s_coarse, u, 0.0) * from_coarse.y;
    }
  }
  textureStore(out_g, vec3<i32>(gid), min(v, vec4<f32>(60000.0)));
  // Pack isotropic starlight above the scattering moments. The march
  // already uses all sixteen sampled texture slots on baseline WebGPU.
  if (stars) {
    let point = b.xyz + (vec3f(gid) + 0.5) * dv_cell(l, true);
    v += vec4f(0, stellar_density(point, b.w, dv_cell(l,true).z) * store);
    let dst = vec3i(gid) + vec3i(0, 0, i32(DV_NZ));
    textureStore(out_level_b, dst, min(v + fine, vec4f(60000)));
    return;
  }
  textureStore(out_g_b, vec3<i32>(gid), clamp(m, vec4<f32>(-60000.0), vec4<f32>(60000.0)));
  v += fine;
  m += m_fine;
  let world = b.xyz + (vec3f(gid) + 0.5) * dv_cell(l, false);
  if (v.x > 0.) { v.x *= arms(world.xy, true).x; }
  textureStore(out_level, vec3<i32>(gid), min(v, vec4<f32>(60000.0)));
  textureStore(out_level_b, vec3<i32>(gid), clamp(m, vec4<f32>(-60000.0), vec4<f32>(60000.0)));
  if (v.x > 0.0 || any(v.yzw > vec3<f32>(0.0))) {
    // Mark this brick and, for a voxel on a brick face, the neighbour that
    // trilinear sampling reaches. Racing stores all write the same value.
    let local = vec3<i32>(gid % DV_BRICK);
    let b = vec3<i32>(gid / DV_BRICK);
    let lo = select(vec3<i32>(0), vec3<i32>(-1), local == vec3<i32>(0));
    let hi = select(vec3<i32>(0), vec3<i32>(1), local == vec3<i32>(i32(DV_BRICK) - 1));
    let top = vec3<i32>(i32(DV_BRICKS_XY) - 1, i32(DV_BRICKS_XY) - 1, i32(DV_BRICKS_Z) - 1);
    for (var z = lo.z; z <= hi.z; z++) {
      for (var y = lo.y; y <= hi.y; y++) {
        for (var x = lo.x; x <= hi.x; x++) {
          let n = b + vec3<i32>(x, y, z);
          if (all(n >= vec3<i32>(0)) && all(n <= top)) { occupancy[dv_brick_index(l, n)] = 1u; }
        }
      }
    }
  }
}
