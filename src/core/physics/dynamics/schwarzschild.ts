// source: Wald, General Relativity (1984), Schwarzschild vacuum. Kretschmann scalar 48 G² M²/(c⁴ r⁶).
export function schwarzschildCurvaturePerM4(horizonM: number, radiusM: number): number {
  const ratio = horizonM / radiusM;
  const radiusM2 = radiusM * radiusM;
  return 12 * ratio * ratio / (radiusM2 * radiusM2);
}
