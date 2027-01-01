// source: CODATA 2018 recommended values in SI. G, the proton mass and atomic mass constant are measured.
export const gravityM3KgS2 = 6.67430e-11;
export const protonKg = 1.67262192369e-27;
export const atomicMassKg = 1.66053906660e-27;
export const lightSpeedMS = 299792458;
export const planckJs = 6.62607015e-34;
export const boltzmannJK = 1.380649e-23;
export const avogadroPerMol = 6.02214076e23;
export const gasConstantJMolK = boltzmannJK * avogadroPerMol;
// source: CODATA 2018, Stefan–Boltzmann constant 2π⁵ k⁴ / (15 h³ c²).
export const stefanWm2K4 = 2 * Math.PI ** 5 * boltzmannJK ** 4 / (15 * planckJs ** 3 * lightSpeedMS ** 2);
// source: ISO 2533 standard atmosphere, Pa.
export const standardPressurePa = 101325;

// source: IAU 2012 B2, 2015 B2 and B3. Nominal solar GM is exact, mass in kg depends on G.
export const astronomicalUnitM = 149597870700;
export const parsecM = astronomicalUnitM * 648000 / Math.PI;
export const solarGravityM3S2 = 1.3271244e20;
export const solarMassKg = solarGravityM3S2 / gravityM3KgS2;
export const solarRadiusM = 6.957e8;
export const solarLuminosityW = 3.828e26;
export const solarTemperatureK = 5772;
// source: Willmer 2018, ApJS 236, 47, Johnson V of the Sun at ten parsecs, Vega magnitudes.
export const solarVisualMagnitude = 4.81;
// source: IAU 2015 B3 nominal GM and equatorial radius at one bar; Archinal et al. 2018 and IUGG mean radii.
export const earthMassKg = 5.9722e24;
export const earthMeanRadiusM = 6.371e6;
export const jupiterMassKg = 1.2668653e17 / gravityM3KgS2;
export const jupiterRadiusM = 7.1492e7;
export const jupiterMeanRadiusM = 6.9911e7;

// source: SI prefixes and CGS conversions, 1 erg = 10⁻⁷ J.
export const lightSpeedKmS = lightSpeedMS / 1e3;
export const lightSpeedCmS = lightSpeedMS * 100;
export const lightSpeedUmS = lightSpeedMS * 1e6;
export const astronomicalUnitKm = astronomicalUnitM / 1e3;
export const planckErgS = planckJs * 1e7;
export const boltzmannErgK = boltzmannJK * 1e7;
export const stefanErgCm2SK4 = stefanWm2K4 * 1e3;
export const gravityCm3GS2 = gravityM3KgS2 * 1e3;
export const solarMassG = solarMassKg * 1e3;
export const solarLuminosityErgS = solarLuminosityW * 1e7;
export const protonG = protonKg * 1e3;
export const parsecCm = parsecM * 100;
export const kiloparsecM = parsecM * 1e3;
export const kiloparsecCm = parsecCm * 1e3;
export const megaparsecCm = parsecCm * 1e6;
export const atomicMassG = atomicMassKg * 1e3;
