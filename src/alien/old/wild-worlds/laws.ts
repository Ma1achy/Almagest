// The old maker's own text (cloud/wild-worlds a1f5b459d, photoreal/tools/objects/wild-worlds/laws.ts). Do not edit; ask it from outside.
// The physics the worlds rest on. Each law is one short function with its source; each world asks them for its numbers, and the pictures use those numbers.
export const G = 6.674e-11, SB = 5.670e-8, RGAS = 8.314, AU = 1.496e11, LSUN = 3.828e26, MSUN = 1.989e30, RSUN = 6.957e8, ME = 5.972e24, RE = 6.371e6, MJ = 1.898e27, RJ = 6.991e7, C2K = 273.15;
/** Light of a star, W: Stefan and Boltzmann. */
export const shineOf = (teff: number, rsun: number): number => 4 * Math.PI * (rsun * RSUN) ** 2 * SB * teff ** 4;
/** Distance at which a star gives this flux, m. */
export const orbitFor = (L: number, flux: number): number => Math.sqrt(L / (4 * Math.PI * flux));
/** Period of an orbit, s: Kepler. */
export const year = (a: number, mass: number): number => 2 * Math.PI * Math.sqrt(a ** 3 / (G * mass));
/** Half width of a round body in the sky, degrees. */
export const halfWidth = (r: number, d: number): number => Math.asin(Math.min(1, r / d)) * 180 / Math.PI;
/** Density of a gas, kg/m3; mu in kg/mol. */
export const density = (p: number, T: number, mu: number): number => p * mu / (RGAS * T);
/** Push of moving air on a square metre, Pa. */
export const push = (rho: number, v: number): number => 0.5 * rho * v * v;
/** Wind on Earth that pushes as hard. */
export const feelsLike = (rho: number, v: number): number => v * Math.sqrt(rho / 1.225);
/** Light on a level leaf and on one that faces the star, over full light, star at this height, degrees. */
export const leafLight = (el: number): { level: number; facing: number } => ({ level: Math.max(0, Math.sin(el * Math.PI / 180)), facing: el > 0 ? 1 : 0 });
/** Length of a total eclipse seen from a moon that circles its planet in the star's plane, s. */
export const eclipse = (rp: number, a: number, period: number): number => period * Math.asin(Math.min(1, rp / a)) / Math.PI;
/** Height of the tide of equilibrium that a body raises, m, from low to high: 3/2 (m/M) (R/d)^3 R. Real seas move more or less than this (Lingam and Loeb 2017). */
export const tide = (m: number, M: number, R: number, d: number): number => 1.5 * (m / M) * (R / d) ** 3 * R;
/** Speed of a long wave in water of this depth, m/s, and the shelf that beats with a tide of period P: a quarter wave (Green; PRIOR). */
export const wave = (g: number, depth: number): number => Math.sqrt(g * depth), shelf = (g: number, depth: number, P: number): number => wave(g, depth) * P / 4;
/** Smallest radius of a round bag that floats by itself, m: skin of this mass a square metre, gas lighter than the air by this much. From 4/3 pi R^3 d = 4 pi R^2 s. */
export const bagRadius = (skin: number, lighter: number): number => 3 * skin / lighter;
/** Load that a bag of radius R carries beyond its skin, kg. */
export const bagLoad = (R: number, skin: number, lighter: number): number => 4 / 3 * Math.PI * R ** 3 * lighter - 4 * Math.PI * R * R * skin;
/** Kite: lift over weight of a sheet of this mass a square metre, and the angle its line makes with the ground, degrees. Coefficients of a flat plate at this tilt, bent for a short wing (NASA Glenn's kite pages: 2 pi a; / (1 + Cl0 / (pi A)); 1.28 sin a + Cl^2 / (.7 pi A)). */
export const kite = (rho: number, v: number, areal: number, g: number, tilt = 14, wing = 2): { lift: number; angle: number } => { const a = tilt * Math.PI / 180, c0 = 2 * Math.PI * a, cl = c0 / (1 + c0 / (Math.PI * wing)), cd = 1.28 * Math.sin(a) + cl * cl / (0.7 * Math.PI * wing), q = push(rho, v); return { lift: q * cl / (areal * g), angle: Math.atan2(q * cl - areal * g, q * cd) * 180 / Math.PI }; };
/** Boiling point of water at a pressure, C (Clausius and Clapeyron with constant heat; 3 K low at 8 bar). */
export const boil = (p: number): number => 1 / (1 / 373.12 - RGAS * Math.log(p / 101325) / 40660) - C2K;
/** Speed of living against that at T0 for a step that costs E, J/mol (Arrhenius; 50 kJ/mol PRIOR). Methane life must work with far smaller steps. */
export const pace = (T: number, T0: number, E = 5e4): number => Math.exp(-E / RGAS * (1 / T - 1 / T0));
/** Light left under a haze of this depth: two streams, no loss in the haze itself, dark ground. */
export const under = (tau: number, asym = 0.65): number => 1 / (1 + 0.75 * (1 - asym) * tau);
/** Warmth of a thin sheet of water that runs s metres from a spring: heat goes to the air at h W/m2/K. */
export const runOff = (s: number, hot: number, air: number, q: number, h = 45): number => air + (hot - air) * Math.exp(-h * s / (4186 * 1000 * q));
/** Living light that a flow of energy can feed, W/m2: a food share, then a light share (Lampyrid light turns about 40 of 100 molecules into photons; the shares here are OURS). */
export const glowFed = (flow: number, food = 0.1, light = 0.02): number => flow * food * light;
/** Heat of a planet that no star warms, W/m2, and the pressure of hydrogen that keeps water liquid under it. Stevenson 1999: Earth's own heat and about a kilobar; more heat asks for less. Scaling OURS: adiabat from a top at T = (F/SB)^(1/4). */
export const blanket = (F: number, Ts = 290, ptop = 2e4, k = 0.28): number => ptop * (Ts / (F / SB) ** 0.25) ** (1 / k);
export const km = (m: number): string => (m / 1000).toPrecision(3) + ' km', hours = (s: number): string => (s / 3600).toPrecision(3) + ' h', days = (s: number): string => (s / 86400).toPrecision(3) + ' days';
