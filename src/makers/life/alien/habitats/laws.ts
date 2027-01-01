import { luminosityW } from '../../../../core/physics/light/stellar';
import { waterTemperatureK } from '../../../../core/physics/matter/vapour';
import { astronomicalUnitM, gasConstantJMolK, gravityM3KgS2, solarLuminosityW, solarMassKg, solarRadiusM, stefanWm2K4, earthMassKg, earthMeanRadiusM, jupiterMassKg, jupiterMeanRadiusM } from '../../../../core/physics/constants';
import { kepler3 } from '../../../../core/physics/orbits/period';
// source: cloud/wild-worlds a1f5b459d wild-worlds/laws.ts
export const G = gravityM3KgS2, SB = stefanWm2K4, RGAS = gasConstantJMolK, AU = astronomicalUnitM, LSUN = solarLuminosityW, MSUN = solarMassKg, RSUN = solarRadiusM, EARTH_MASS_KG = earthMassKg, EARTH_RADIUS_M = earthMeanRadiusM, JUPITER_MASS_KG = jupiterMassKg, JUPITER_RADIUS_M = jupiterMeanRadiusM, C2K = 273.15;
// source: Stefan-Boltzmann law (W)
export const shineOf = (teff: number, rsun: number): number => luminosityW(rsun * RSUN, teff);
export const orbitFor = (L: number, flux: number): number => Math.sqrt(L / (4 * Math.PI * flux));
export { kepler3 as year };
export const halfWidth = (r: number, d: number): number => Math.asin(Math.min(1, r / d)) * 180 / Math.PI;
// source: ideal gas law (kg/m3)
export const density = (p: number, T: number, mu: number): number => p * mu / (RGAS * T);
// source: dynamic pressure 1/2 * rho * v^2 (Pa)
export const push = (rho: number, v: number): number => 0.5 * rho * v * v;
export const feelsLike = (rho: number, v: number): number => v * Math.sqrt(rho / 1.225);
export const leafLight = (el: number): { level: number; facing: number } => ({ level: Math.max(0, Math.sin(el * Math.PI / 180)), facing: el > 0 ? 1 : 0 });
export const eclipse = (rp: number, a: number, period: number): number => period * Math.asin(Math.min(1, rp / a)) / Math.PI;
export { equilibriumRangeM as tide } from '../../../../core/physics/orbits/tides';
// source: Green's law, ESTIMATE (m/s)
export const wave = (g: number, depth: number): number => Math.sqrt(g * depth), shelf = (g: number, depth: number, P: number): number => wave(g, depth) * P / 4;
export { buoyantRadiusM as bagRadius, payloadKg as bagLoad } from '../../../../core/physics/dynamics/buoyancy';
// source: NASA Glenn kite lift/drag equations (deg)
export const kite = (rho: number, v: number, areal: number, g: number, tilt = 14, wing = 2): { lift: number; angle: number } => { const a = tilt * Math.PI / 180, c0 = 2 * Math.PI * a, cl = c0 / (1 + c0 / (Math.PI * wing)), cd = 1.28 * Math.sin(a) + cl * cl / (0.7 * Math.PI * wing), q = push(rho, v); return { lift: q * cl / (areal * g), angle: Math.atan2(q * cl - areal * g, q * cd) * 180 / Math.PI }; };
export const boil = (p: number): number => waterTemperatureK(p) - C2K;
// source: Arrhenius, ESTIMATE (50 kJ/mol)
export const pace = (T: number, T0: number, E = 5e4): number => Math.exp(-E / RGAS * (1 / T - 1 / T0));
export const under = (tau: number, asym = 0.65): number => 1 / (1 + 0.75 * (1 - asym) * tau);
// source: Newtonian cooling of flowing water sheet (Cp = 4186 J/kg/K)
export const runOff = (s: number, hot: number, air: number, q: number, h = 45): number => air + (hot - air) * Math.exp(-h * s / (4186 * 1000 * q));
// source: Lampyrid bioluminescence (~40% QE), ESTIMATE (shares; W/m2)
export const glowFed = (flow: number, food = 0.1, light = 0.02): number => flow * food * light;
// source: Stevenson 1999, ESTIMATE (adiabat scaling; W/m2)
export const blanket = (F: number, Ts = 290, ptop = 2e4, k = 0.28): number => ptop * (Ts / (F / SB) ** 0.25) ** (1 / k);
export const formatKm = (m: number): string => (m / 1000).toPrecision(3) + ' km', hours = (s: number): string => (s / 3600).toPrecision(3) + ' h', days = (s: number): string => (s / 86400).toPrecision(3) + ' days';
