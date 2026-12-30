// #import ./solid.wgsl

// #import ../shaders/surface-hit.wgsl
@group(0) @binding(5) var<storage, read_write> picture_hits: array<PictureHit>;

@compute @workgroup_size(8, 8, 1)
fn clearSurfaceHits(@builtin(global_invocation_id) gid: vec3u) {
  if (gid.x >= clear_cfg.width || gid.y >= clear_cfg.height) { return; }
  let idx = gid.y * clear_cfg.width + gid.x;
  let priorM = picture_hits[idx].depthMotionEmitter.x;
  let limitM = select(CLR_FAR_M, priorM, priorM > 0.0);
  let dir = clr_camera_ray(gid.x, gid.y);
  let pxAng = 1.0 / clear_cfg.focalPx;
  let up = clr_up();
  let hit = clr_nearest_brick(vec3f(0.0), dir, pxAng, limitM, up);
  if (hit.hit == 0u) { return; }
  let exterior = clr_detect_med(hit.pointM + CLR_EPS * hit.normal);
  let shade = clr_solid(hit, dir, exterior, up, pxAng);
  picture_hits[idx] = opaqueHit(hit.distanceM, hit.normal, 0u, shade.radiance);
}
