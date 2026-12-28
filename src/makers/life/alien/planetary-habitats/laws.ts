import { orbitalPeriodS } from '../../../../core/physics/orbits/period';
// source: cloud/wild-worlds a1f5b459d wild-worlds/laws.ts
export const G = 6.674e-11, SB = 5.670e-8, RGAS = 8.314, AU = 1.496e11, LSUN = 3.828e26, MSUN = 1.989e30, RSUN = 6.957e8, EARTH_MASS_KG = 5.972e24, EARTH_RADIUS_M = 6.371e6, JUPITER_MASS_KG = 1.898e27, JUPITER_RADIUS_M = 6.991e7, C2K = 273.15;
// source: Stefan-Boltzmann law (W)
export const shineOf = (teff: number, rsun: number): number => 4 * Math.PI * (rsun * RSUN) ** 2 * SB * teff ** 4;
export const orbitFor = (L: number, flux: number): number => Math.sqrt(L / (4 * Math.PI * flux));
// source: Kepler's third law (s)
export const year = (a: number, mass: number): number => orbitalPeriodS(a, G * mass);
export const halfWidth = (r: number, d: number): number => Math.asin(Math.min(1, r / d)) * 180 / Math.PI;
// source: ideal gas law (kg/m3)
export const density = (p: number, T: number, mu: number): number => p * mu / (RGAS * T);
// source: dynamic pressure 1/2 * rho * v^2 (Pa)
export const push = (rho: number, v: number): number => 0.5 * rho * v * v;
export const feelsLike = (rho: number, v: number): number => v * Math.sqrt(rho / 1.225);
export const leafLight = (el: number): { level: number; facing: number } => ({ level: Math.max(0, Math.sin(el * Math.PI / 180)), facing: el > 0 ? 1 : 0 });
export const eclipse = (rp: number, a: number, period: number): number => period * Math.asin(Math.min(1, rp / a)) / Math.PI;
// source: equilibrium tide 3/2 (m/M) (R/d)^3 R; Lingam & Loeb 2017 (m)
export const tide = (m: number, M: number, R: number, d: number): number => 1.5 * (m / M) * (R / d) ** 3 * R;
// source: Green's law, ESTIMATE (m/s)
export const wave = (g: number, depth: number): number => Math.sqrt(g * depth), shelf = (g: number, depth: number, P: number): number => wave(g, depth) * P / 4;
// source: buoyancy balance 4/3 pi R^3 d = 4 pi R^2 s (m)
export const bagRadius = (skin: number, lighter: number): number => 3 * skin / lighter;
export const bagLoad = (R: number, skin: number, lighter: number): number => 4 / 3 * Math.PI * R ** 3 * lighter - 4 * Math.PI * R * R * skin;
// source: NASA Glenn kite lift/drag equations (deg)
export const kite = (rho: number, v: number, areal: number, g: number, tilt = 14, wing = 2): { lift: number; angle: number } => { const a = tilt * Math.PI / 180, c0 = 2 * Math.PI * a, cl = c0 / (1 + c0 / (Math.PI * wing)), cd = 1.28 * Math.sin(a) + cl * cl / (0.7 * Math.PI * wing), q = push(rho, v); return { lift: q * cl / (areal * g), angle: Math.atan2(q * cl - areal * g, q * cd) * 180 / Math.PI }; };
// source: Clausius-Clapeyron with constant Hv (C)
export const boil = (p: number): number => 1 / (1 / 373.12 - RGAS * Math.log(p / 101325) / 40660) - C2K;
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
