// Star depth for every page, a few slices a frame. The star and the weather move slowly; the camera does not matter here.
// #import ./common.wgsl
// #import ./cloud-common.wgsl
@group(2) @binding(0) var o_shade: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(8, 8, 1) fn light(@builtin(global_invocation_id) id: vec3u) {
  let side = u32(P.light.x); let ns = u32(P.light.y); let sl = u32(P.light.z) + id.z; if (id.x >= side || id.y >= side || sl >= ns * P.frame.w) { return; }
  let pg = sl / ns; let g = P.pages[pg]; let R = P.eye.w; let q = ((vec2f(id.xy) + 0.5) / f32(side) * 2.0 - 1.0) * g.k.y / R; let r2 = dot(q, q); if (r2 > 0.9999) { textureStore(o_shade, vec3u(id.xy, sl), vec4f(0.0)); return; }
  // from page axes to the local frame; heights over the sphere stay small numbers
  let z = height_of_slice(f32(sl % ns)); let x = q.x * R - g.e.w; let y = q.y * R - g.n.w; let w = R * sqrt(1.0 - r2) - g.c.w; var p = g.e.xyz * x + g.n.xyz * y + g.c.xyz * w; let up = up_at(p); p += up * (z - height_of(p));
  let top = P.right.w; var a = 0.0; var b = 0.0; let m = dot(up, P.star.xyz); let h = sqrt(z * (z + 2.0 * R)) / (R + z); let vox = 2.0 * g.k.y / f32(side);
  if (m > -h - 0.004) { let e = meet(p, P.star.xyz, top); let len = min(max(e.y, 0.0), 420.0); if (len > 1e-4) { let n = u32(clamp(ceil(len * sqrt(max(1.0 - m * m, 0.0)) / (0.6 * vox)), 2.0, P.tune.z)); a = depth_columns(p, P.star.xyz, len, n, max(0.5 * vox, len / 40.0)); } } else { a = 510.0; }
  if (m > -0.13) { let e = meet(p, -P.star.xyz, 0.0); var len = 420.0; if (e.x <= e.y && e.x > 0.0) { len = min(e.x, 420.0); } else { let f = meet(p, -P.star.xyz, top); len = min(max(f.y, 0.0), 420.0); } if (len > 1e-4 && z > 0.02) { let n = u32(clamp(ceil(len * sqrt(max(1.0 - m * m, 0.0)) / (0.6 * vox)), 1.0, 6.0)); b = depth_columns(p, -P.star.xyz, len, n, max(0.5 * vox, len / 12.0)); } }
  textureStore(o_shade, vec3u(id.xy, sl), vec4f(log2(1.0 + vec2f(a, b)) / 9.0, 0.0, 1.0));
}
