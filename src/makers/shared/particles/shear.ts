import { log } from '../../../core/math/det';
import { len } from '../../../core/math/vec';
import type { ParticleSourceRecord, Vector3Mps } from './types';

// source: von Karman constant kappa = 0.40, neutral log profile u_* = kappa * U_10 / ln(10 / z_0) with z_0 = 0.02 m on the particle bench.
export function frictionSpeedMS([x, y]: Vector3Mps, roughnessM = 0.02) {
  return roughnessM > 0 ? 0.4 * Math.hypot(x, y) / log(10 / roughnessM) : 0;
}

export function erosion(source: ParticleSourceRecord) {
  const { wind, parts, gravityMps2, fluidDensityKgM3 } = source;
  const [halfWidthM, halfLengthM] = parts.emission.halfExtentM;
  const areaM2 = Math.max(0.25, 4 * halfWidthM * halfLengthM);
  const fetchM = Math.max(1, 2 * halfWidthM);
  const speed = wind.frictionSpeedMS ?? frictionSpeedMS(wind.referenceWindMps, wind.roughnessLengthM);
  const threshold = parts.body.resuspensionThresholdMps;
  // source: Bagnold 1941 saltation erosion flux Q_s ~ (rho_air / g) * u_* * (u_*^2 - u_*t^2) divided by cell fetch width.
  const gravityMS2 = Math.max(0.1, len(gravityMps2));
  const lossKgM2S = speed > threshold ? fluidDensityKgM3 / gravityMS2 * speed * (speed ** 2 - threshold ** 2) / fetchM : 0;
  return { areaM2, lossKgM2S, windFriction: speed };
}
