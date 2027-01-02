// source: planet-air/air.py, inverse of quadratic angular spacing.
fn airPhaseCoordinate(c: f32) -> f32 {
  return sqrt(acos(clamp(c, -1.0, 1.0)) / AIR_PI) * f32(AIR_NT - 1u);
}
