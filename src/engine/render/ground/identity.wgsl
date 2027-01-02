struct GroundGeometry {
  @location(0) shape: vec4u,
  @location(1) identity: vec4u,
  @builtin(frag_depth) depth: f32,
}
