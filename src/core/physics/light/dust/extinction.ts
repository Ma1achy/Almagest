const MICROMETRES_TO_PER_KM = 1e9;
export function extinctionPerKm(massKgM3: number, radiusUm: number, densityKgM3: number): number {
  // source: large-particle limit, extinction efficiency 2: 3 LWC / (2 density radius)
  return 1.5 * massKgM3 * MICROMETRES_TO_PER_KM / (radiusUm * densityKgM3);
}
