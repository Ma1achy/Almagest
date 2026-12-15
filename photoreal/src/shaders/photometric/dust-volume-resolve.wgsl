// #import ./dust-volume-common.wgsl

// Resolve one clipmap level: its own deposits plus the already resolved
// coarser level, so each level holds the whole field (coarsest first).
// r = kappa_V (per scene unit), gba = emissivity (scaled by clip.cfg.z).

@group(0) @binding(0) var<uniform> clip: DustClip;
@group(0) @binding(1) var<uniform> level: vec4<u32>;
@group(0) @binding(2) var<storage, read> accum: array<u32>;
@group(0) @binding(3) var t_coarse: texture_3d<f32>;
@group(0) @binding(4) var s_coarse: sampler;
@group(0) @binding(5) var out_level: texture_storage_3d<rgba16float, write>;
@group(0) @binding(6) var<storage, read_write> occupancy: array<u32>;

@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= DV_N || gid.y >= DV_N || gid.z >= DV_NZ) { return; }
  let l = level.x;
  let b = clip.lv[l];
  let i = dv_index(gid.x, gid.y, gid.z) * 4u;
  var v = vec4<f32>(
    f32(accum[i]) / DV_FIXED,
    bitcast<f32>(accum[i + 1u]),
    bitcast<f32>(accum[i + 2u]),
    bitcast<f32>(accum[i + 3u]),
  );
  if (l + 1u < u32(clip.cfg.x)) {
    let p = b.xyz + (vec3<f32>(gid) + 0.5) * vec3<f32>(b.w, b.w, b.w * DV_ZRATIO);
    let u = dv_uvw(clip.lv[l + 1u], p);
    if (all(u >= vec3<f32>(0.0)) && all(u <= vec3<f32>(1.0))) {
      v += textureSampleLevel(t_coarse, s_coarse, u, 0.0);
    }
  }
  textureStore(out_level, vec3<i32>(gid), min(v, vec4<f32>(60000.0)));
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
