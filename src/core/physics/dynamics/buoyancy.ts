// source: Archimedes, spherical volume times density contrast balances area times loaded skin mass.
export function buoyantRadiusM(skinKgM2: number, liftKgM3: number, loadRatio = 0): number {
  return liftKgM3 > 0 ? 3 * skinKgM2 * (1 + loadRatio) / liftKgM3 : Infinity;
}

export function payloadKg(radiusM: number, skinKgM2: number, liftKgM3: number): number {
  return 4 * Math.PI * radiusM * radiusM * (radiusM * liftKgM3 / 3 - skinKgM2);
}
