// source: Hines (1960), Lindzen (1981), internal gravity waves, amplitude growth and convective saturation.
fn glowHorizontalKm(radiusKm: f32, axisCosine: f32) -> f32 {
  return radiusKm * axisCosine;
}

fn glowPhaseRad(horizontalKm: f32, heightKm: f32, horizontalRadKm: f32, verticalRadKm: f32, offsetRad: f32) -> f32 {
  return horizontalRadKm * horizontalKm + verticalRadKm * heightKm + offsetRad;
}

fn glowModeKm(heightKm: f32, scaleKm: f32, amplitudeKm: f32, saturationKm: f32, phaseRad: f32, envelope: f32) -> f32 {
  let growth = exp(clamp(heightKm / (2.0 * scaleKm), -3.0, 2.0));
  let packet = clamp(0.55 + 0.55 * envelope, 0.0, 1.0);
  return min(amplitudeKm * growth, saturationKm) * packet * sin(phaseRad);
}

fn glowDisplacementKm(totalKm: f32, scaleKm: f32) -> f32 {
  let limitKm = 0.35 * scaleKm;
  return clamp(totalKm, -limitKm, limitKm);
}

// source: Swenson & Gardner (1998), equations 5–8 and 12–17, polarization and minor-species continuity.
fn glowDensity(liftKm: f32, scaleKm: f32, gamma: f32) -> f32 {
  return (gamma - 1.0) / gamma * (liftKm / scaleKm);
}

fn glowSpecies(liftKm: f32, scaleKm: f32, gamma: f32, heightKm: f32, widthKm: f32) -> f32 {
  let gradient = -heightKm / max(widthKm * widthKm, 1e-6);
  return -liftKm * gradient - (liftKm / scaleKm) / gamma;
}

fn glowRatio(density: f32, species: f32, thermalPower: f32, densityPower: f32, speciesPower: f32) -> f32 {
  let thermal = pow(clamp(1.0 - density, 0.4, 2.2), thermalPower);
  let gas = pow(clamp(1.0 + density, 0.4, 2.2), densityPower);
  let emitter = pow(clamp(1.0 + species, 0.15, 3.0), speciesPower);
  return clamp(thermal * gas * emitter, 0.05, 6.0);
}
