// Renderer-local storage records matching photometric/gpu/scene-buffers.ts.
// U1, 80 bytes per active frame. Use rotation * ((p - cameraHi) - cameraLo) in local pc.
struct FrameTableEntry {
  rotation: mat3x3<f32>,
  cameraHi: vec3<f32>,
  cameraLo: vec3<f32>,
}

// G4/S to O2, 32 bytes per point. Scene pixels and extincted, propagated nMgy per
// band, integrated over the source. Only the global optics pass applies the PSF.
struct PointSource {
  positionPx: vec2<f32>,
  fluxNmgy: vec3<f32>,
}
