fn surfacePixelSizeM(acrossM: vec3f, downM: vec3f) -> f32 {
  worldAcrossM = acrossM;
  worldDownM = downM;
  pixelAcrossM = worldAcrossM;
  pixelDownM = worldDownM;
  return max(length(worldAcrossM), length(worldDownM));
}
