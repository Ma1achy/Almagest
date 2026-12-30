fn surfacePixelSizeM(acrossM: vec3f, downM: vec3f) -> f32 {
  worldAcrossM = acrossM;
  worldDownM = downM;
  pixelAcrossM = worldAcrossM;
  pixelDownM = worldDownM;
  return max(length(worldAcrossM), length(worldDownM));
}

var<private> seenPixelM: f32;
// source: the old engine's ground-matter.wgsl, ground_near: a pixel on ground seen aslant is as wide as the mean of its two sides
fn groundPixelSizeM(p: SurfaceVertex, normal: vec3f) -> f32 {
  let v = views[p.frame];
  let eye = normalize(p.toEyeM);
  let facing = max(dot(eye, normal), 0.05);
  let wideM = dot(p.toEyeM, v.back) / v.focalPx;
  surfacePixelSizeM(wideM * (v.right - eye * (dot(v.right, normal) / facing)), wideM * (v.down - eye * (dot(v.down, normal) / facing)));
  return wideM / sqrt(facing);
}
