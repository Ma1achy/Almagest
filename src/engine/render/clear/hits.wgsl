// #import ./solid.wgsl

struct ClrPictureHit {
  depthMotionEmitter: vec4f,
  normalFlags: vec4f,
  emitted: vec4f,
  reflected: vec4f,
  transmission: vec4f,
}

@group(0) @binding(5) var<storage, read_write> picture_hits: array<ClrPictureHit>;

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
  picture_hits[idx] = ClrPictureHit(vec4f(hit.distanceM, 0.0, 0.0, 0.0), vec4f(hit.normal, bitcast<f32>(2u)),
    vec4f(0.0), vec4f(shade.radiance, 0.0), vec4f(0.0));
}
