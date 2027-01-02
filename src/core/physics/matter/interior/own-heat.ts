// source: Turcotte & Schubert 2002 Geodynamics Table 4.2 bulk silicate Earth radiogenic power at 4.5 Gyr (~5.0e-12 W/kg)
export const SILICATE_RADIOGENIC_W_KG = 5.0e-12;

// source: Turcotte & Schubert 2002 radiogenic decay (U-238 4.468 Gyr, U-235 0.704 Gyr, Th-232 14.05 Gyr, K-40 1.248 Gyr)
export function radiogenicDecayFactor(ageGyr: number): number {
  const delta = 4.5 - Math.max(0, ageGyr);
  return (
    0.39 * 2 ** (delta / 4.468)
    + 0.017 * 2 ** (delta / 0.704)
    + 0.413 * 2 ** (delta / 14.05)
    + 0.18 * 2 ** (delta / 1.248)
  );
}

export function secularCooling(massKg: number, radiusEarth: number, ageGyr: number): { readonly coolingTauGyr: number; readonly secularW: number } {
  // source: Stevenson, Spohn & Schubert 1983 Icarus 54, 466 secular cooling relaxation tau ~ 3.8 Gyr * (R / R_earth)^1.35
  const coolingTauGyr = 3.8 * (radiusEarth ** 1.35);
  // source: Davies & Davies 2010 Solid Earth 1, 5 Earth secular cooling ~26 TW at 4.54 Gyr (~1.48e-11 W/kg initial)
  const secularW = massKg * 1.48e-11 * (radiusEarth ** 0.7) * Math.exp(-ageGyr / Math.max(0.08, coolingTauGyr));
  return { coolingTauGyr, secularW };
}

// source: Burrows et al. 1997 ApJ 491, 856 giant & brown dwarf Kelvin-Helmholtz cooling L ~ (4.5/t)^1.2
export const contractionShare = (ageGyr: number): number => (4.5 / Math.max(0.02, ageGyr)) ** 1.2;
