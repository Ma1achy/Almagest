struct FrameTableEntry {
  rotation: mat3x3<f32>,
  cameraHi: vec3<f32>,
  cameraLo: vec3<f32>,
}

struct PointSource {
  positionPx: vec2<f32>,
  fluxNmgy: vec3<f32>,
}
