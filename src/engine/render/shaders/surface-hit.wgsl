struct PictureHit {
  depthMotionEmitter: vec4f,
  normalFlags: vec4f,
  emitted: vec4f,
  reflected: vec4f,
  transmission: vec4f,
}

fn opaqueHit(distanceM: f32, normal: vec3f, emitter: u32, leavingWm2Sr: vec3f) -> PictureHit {
  return PictureHit(vec4f(distanceM, 0.0, 0.0, bitcast<f32>(emitter)), vec4f(normal, bitcast<f32>(2u)),
    vec4f(0.0), vec4f(leavingWm2Sr, 0.0), vec4f(0.0));
}
