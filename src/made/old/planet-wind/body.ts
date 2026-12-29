// @ts-nocheck
// Of the old makers' wind.ts, in a file of its own so that no two files load each other.
/** What the wind needs of a body's record. SI units. */
export interface WindBody {
  name: string; R: number; g: number;
  /** Rotation, rad/s; the axis is +z; negative turns the other way. */ spin: number; /** Always one face to the star (toward +x). */ locked?: boolean;
  /** Surface temperature, K, and pressure, Pa; gas constant and heat capacity, J/kg/K; gas viscosity, m2/s. */ T: number; p: number; gas: number; cp: number; nu: number;
  /** Typical 10 m wind over open ground or sea, m/s. Left out: from the heat engine, see `engineSpeed`. */ mean?: number; /** Absorbed starlight, W/m2. */ flux: number;
  /** Depth of the stirred layer, m. */ depth: number; /** Surface minus air temperature over water, K. */ dT: number; /** Roughness of open land, m. */ rough: number;
  /** Day, s, for sea breeze; sun toward +x at t = 0. */ day: number;
  /** Seeded great storms alive at a time (hurricanes), on average. */ storms: number;
}
export const BODIES: Record<string, WindBody> = {
  earth: { name: 'earth', R: 6.371e6, g: 9.81, spin: 7.292e-5, T: 288, p: 101325, gas: 287, cp: 1005, nu: 1.5e-5, mean: 6.6, flux: 240, depth: 900, dT: 1, rough: 0.03, day: 86400, storms: 1.5 },
  ocean: { name: 'ocean', R: 6.8e6, g: 11, spin: 6e-5, T: 292, p: 1.6e5, gas: 287, cp: 1005, nu: 1e-5, flux: 235, depth: 900, dT: 1, rough: 0.03, day: 1.05e5, storms: 4 },
  locked: { name: 'locked', R: 7e6, g: 10.8, spin: 6.5e-6, locked: true, T: 285, p: 1e5, gas: 287, cp: 1005, nu: 1.5e-5, flux: 230, depth: 1200, dT: 2, rough: 0.03, day: 9.7e5, storms: 1 },
  mars: { name: 'mars', R: 3.39e6, g: 3.71, spin: 7.088e-5, T: 215, p: 700, gas: 189, cp: 740, nu: 7e-4, mean: 7, flux: 110, depth: 5000, dT: 8, rough: 0.01, day: 88775, storms: 0 },
  titan: { name: 'titan', R: 2.575e6, g: 1.35, spin: 4.56e-6, T: 92, p: 1.467e5, gas: 290, cp: 1040, nu: 1.2e-6, mean: 0.7, flux: 0.4, depth: 800, dT: 0.05, rough: 0.005, day: 1.378e6, storms: 0 },
};
/** Air density at the ground. */ export const density = (b: WindBody) => b.p / (b.gas * b.T);
/** Mean surface wind if one per cent of the absorbed light drives wind and drag spends it: (0.01 F / (rho Cd))^(1/3). Order of magnitude (DERIVED). */
export const engineSpeed = (b: WindBody) => 0.75 * Math.cbrt(0.01 * b.flux / (density(b) * 2e-3));
