// Draw the half-resolution dust planes of this frame's camera from the far sky: the planes the march would write
// (dust-volume-march.wgsl), so that everything after them stays as it is.
// #import ./dust-depths.wgsl
// #import ./dust-closure.wgsl
@group(0) @binding(0) var<uniform> cl: ClosureU; // now, cuts, lim, k_ext as for a page; grid.xy: the levels
@group(0) @binding(1) var fs_light: texture_2d_array<f32>;
@group(0) @binding(2) var fs_dist: texture_2d_array<f32>;
@group(0) @binding(3) var<storage, read> fs_map: array<vec2u>;
@group(0) @binding(4) var<storage, read> fs_eye: array<vec4f>;
@group(0) @binding(5) var out_a: texture_storage_2d<rgba32float, write>;
@group(0) @binding(6) var out_b: texture_storage_2d<rgba32float, write>;
@group(0) @binding(7) var out_t: texture_storage_2d<rgba32float, write>;
// #import ./far-sky.wgsl

@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(out_t))) { return; }
  let d = cl_ray(cl.now, vec2f(id.xy)).d;
  let dl = length(d); let level = FsLevel(cl.grid.x, cl.grid.y);
  var E = vec3f(0.0); var tr = vec3f(1.0);
  var s0 = cl.lim.x / dl;
  for (var k = 0u; k < CL_K; k++) {
    var end = cl.lim.y;
    if (k < CL_K - 1u) { end = cl.cuts[k]; }
    let s1 = max(end / dl, s0);
    let c = fs_read(d, k, s0, s1, level);
    E += tr * c.light;
    tr *= exp(-cl.k_ext.xyz * c.column);
    // Depths are counted from the camera's numeric origin (now.at.w before the eye), as the march's are.
    cl_tau[k + 1u] = c.column; cl_pos[k + 1u] = c.at - cl.now.at.w; cl_wid[k + 1u] = max(min(c.at - s0, s1 - c.at), 0.0);
    s0 = s1;
  }
  let K = cl_knots();
  textureStore(out_a, id.xy, vec4f(K[0], K[1], K[2], K[3]));
  textureStore(out_b, id.xy, vec4f(K[4], K[5], K[6], K[7]));
  textureStore(out_t, id.xy, vec4f(cl_tau[1] + cl_tau[2] + cl_tau[3] + cl_tau[4], E * cl.k_ext.w / (cl.lim.w * dl * dl * dl)));
}
