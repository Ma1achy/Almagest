// The laws: numbers in, numbers out, SI units unless said. Each has its source label: SEARCH read as a search summary, PRIOR from memory, DERIVED worked out here, OURS chosen.
// "Range" is where the law was measured; outside it the function still answers and the document says it is stretched.
import { GAS, YEAR, type Liquid } from './world.ts';
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
/** How deep a wave of temperature with this period reaches (1/e), m. DERIVED from the heat equation. */
export const skin = (period: number, kappa = 1e-6): number => Math.sqrt(kappa * Math.min(period, 1e12) / Math.PI);

// ---- cracks from shrinking, whatever makes it shrink
/** Crack spacing over the depth of the layer that shrinks: about 3 for mud deeper than 2 mm (Goehring and others 2010, SEARCH); 0.8 to 1.2 when joints in a bed are saturated (Bai and Pollard 2000, SEARCH). */
export const CRACK_RATIO = 3, JOINT_RATIO = 1.1;
export const crackSpacing = (depth: number, ratio = CRACK_RATIO): number => ratio * depth;
/** Strain at which a layer of this depth cracks: thin layers hold (critical thickness near 2 mm in mud, SEARCH). */
export const cracksAt = (depth: number, strain: number): boolean => depth > 0.0015 && strain > 0.004;
/** Edges of thin plates curl: rise of the rim, m. Falls away over about 25 mm (OURS). */
export const curl = (depth: number, strain: number): number => 1.2 * strain * crackSpacing(depth) * Math.exp(-depth / 0.025);
/** Width of a salt plate: set by the rolls of heavy brine in the wet ground below, not by crust thickness: metres (Lasser and others 2023, SEARCH). Diffusion over evaporation gives the length; the factor 60 puts Earth's 0.6 m a year at 1.6 m (fitted, DERIVED). */
export const saltPlate = (evap: number): number => clamp(60 * 0.4 * 1.3e-9 / Math.max(evap / YEAR, 1e-10), 0.8, 4);

// ---- cooling melt
/** Width of cooling columns: front speed x width / diffusivity = 0.3 (Goehring and Morris 2008, field best fit, SEARCH). */
export const columnWidth = (v: number, kappa = 6.5e-7): number => 0.3 * kappa / v;
/** Speed of the cooling front at a depth below the face that loses heat. Dry: conduction, front depth = 2 x 0.7 sqrt(kappa t), so v = 0.98 kappa / depth, and width comes out as 0.3 of the depth (DERIVED). Water that reaches the cracks keeps the front quick: 6e-7 m/s for rain-soaked flows (PRIOR). */
export const frontSpeed = (depth: number, wet: number, kappa = 6.5e-7): number => Math.max(0.98 * kappa / Math.max(depth, 0.02), 6e-7 * wet);
/** Glassy skin: as deep as cooling gets within the time crystals need. Basalt about 60 s (skin of 6 mm), rhyolite over 1e7 s (metres) (PRIOR). */
export const glassDepth = (wait: number, kappa = 6.5e-7): number => Math.sqrt(kappa * wait);
/** Share of bubbles in melt with a mass share `gas` of steam at pressure p. Above 0.65 bubbles join and drain (PRIOR). DERIVED from the gas law. */
export const bubbleShare = (gas: number, p: number, T = 1400): number => { const v = gas * 2700 / 0.018 * GAS * T / Math.max(p, 2e4); return Math.min(0.65, v / (1 + v)); };

// ---- frost
/** Share of the year a rock face spends in the cracking range, 3 to 8 K below freezing (Walder and Hallet 1985, Anderson 1998, SEARCH; strong rock cracks colder, down to 15 K below, SEARCH). For other liquids the same span is scaled by freezing point / 273 (stretched). */
export function frostWindow(T: number, dT: number, yT: number, l: Liquid, tough = 0): number { const k = l.freeze / 273.15, hi = l.freeze - (3 + 2 * tough) * k, lo = l.freeze - (8 + 7 * tough) * k; let n = 0; for (let i = 0; i < 24; i++) for (let j = 0; j < 12; j++) { const t = T + yT * Math.cos(i / 24 * 6.2832) + dT * Math.cos((j + 0.5) / 12 * 6.2832); if (t < hi && t > lo) n++; } return n / 288; }
/** Times a year the freezing point is crossed at the surface. */
export function crossings(T: number, dT: number, yT: number, l: Liquid, day: number, year: number): number { let n = 0; for (let i = 0; i < 48; i++) if (Math.abs(T + yT * Math.cos(i / 48 * 6.2832) - l.freeze) < dT) n++; const days = n / 48 * (Number.isFinite(day) ? year / day : 0); return 2 * days + (Math.abs(T - l.freeze) < yT ? 2 : 0); }
/** Rock loosened by frost, m a year: 0.6 mm in soaked soft rock that is always in range, less in strong rock (rates of alpine walls 0.1 to 1 mm a year, PRIOR). Short visits do little, since ice needs time to draw water in: below a fifth of the year the rate falls as the square (OURS; crossings alone are not enough, SEARCH). */
export const frostRate = (window: number, damp: number, strength: number): number => 2.4e-3 * window * Math.min(1, window / 0.2) * damp * (6 / strength);

// ---- heat stress
/** Rock loosened by daily heating, m a year. Grows as the cube of the swing (crack growth in the manner of Paris and Erdogan, exponent PRIOR); 10 cm stones break in 1e4 to 1e5 yr at 100 K swings (Delbo and others 2014; time PRIOR). Counts cycles, so slow days do less; needs no air. */
export const heatRate = (dT: number, day: number, strength: number): number => (Number.isFinite(day) ? 5e-7 * (dT / 50) ** 3 * (86400 / day) ** 0.5 * (6 / strength) : 0);

// ---- wind
/** Friction speed that starts grains of width d moving (Shao and Lu 2000, SEARCH for the form and the cohesion near 3e-4 kg/s2). */
export const windThreshold = (d: number, rhoS: number, rho: number, g: number): number => 0.111 * Math.sqrt((rhoS - rho) / rho * g * d + 3e-4 / (rho * d));
/** Impact threshold over fluid threshold: 0.8 Earth, 0.1 Mars, over 1 Venus and Titan (Kok and others 2012, SEARCH). Between them by density ratio (fitted, DERIVED). */
export const impactRatio = (rhoS: number, rho: number): number => clamp(0.8 * (2200 / (rhoS / rho)) ** 0.42, 0.1, 1.0);
/** Grain width most easily moved, m. DERIVED: the minimum of the law above. */
export const easyGrain = (rhoS: number, rho: number, g: number): number => Math.sqrt(3e-4 / ((rhoS - rho) * g));
/** Sand passing a metre of width, kg/m/s, when it blows (Bagnold's cube with threshold; constant 2.6, PRIOR). */
export const sandFlux = (u: number, ut: number, rho: number, g: number): number => (u > ut ? 2.6 * rho / g * u ** 3 * (1 - ut / u) * (1 + ut / u) ** 2 : 0);
/** Wear of a face standing in blowing sand, m a year. Energy of the grains over rock strength; the constant puts simulated Mars rates in 7.7 to 210 micron a year (NTRS record, SEARCH). share: part of the year it blows. */
export const windWear = (q: number, u: number, strength: number, share: number): number => 1.3e-6 * q * (18 * u) ** 2 / (strength * 1e6) * share * YEAR;
/** Height where most wear is done, m: hop height, about 8 u2 / g (PRIOR: 0.1 to 0.4 m on Earth). */
export const wearHeight = (u: number, g: number): number => clamp(5 * u * u / g, 0.03, 2.5);
/** Spacing of sand ripples from hop length: 0.1 m on Earth. In thin air drag ripples of 1 to 3 m join them (PRIOR, Lapotre and others 2016): water-like scale nu / u. */
export const rippleLength = (u: number, g: number): number => clamp(9 * u * u / g, 0.05, 0.4);
export const dragRipple = (rho: number, u: number, visc = 1.2e-5): number => { const nu = visc / Math.max(rho, 1e-4); return 2.5e3 * nu / Math.max(u, 0.05) ; };
/** Slope at which loose dry grains come to rest, rise over run: 32 to 36 degrees, more when angular. Taken as free of gravity (some drop-tower work says it changes a little; not settled). */
export const repose = (round: number): number => 0.75 - 0.13 * round;

// ---- running liquid
/** Depth of flow from discharge per width q (m2/s) on slope S, Manning's law with gravity made plain (n = 0.035 at 9.81). */
export const flowDepth = (q: number, S: number, g: number): number => (q * 0.035 * Math.sqrt(9.81 / g) / Math.sqrt(Math.max(S, 1e-5))) ** 0.6;
/** Largest grain the flow moves (Shields number 0.045, PRIOR). Gravity cancels in the drag against weight; it stays in the depth. Thresholds on Earth, Mars and Titan are dynamically alike (SEARCH). */
export const moved = (depth: number, S: number, rhoS: number, rho: number): number => rho * depth * S / (0.045 * Math.max(rhoS - rho, 30));
/** Fall speed of a grain (Ferguson and Church 2004, PRIOR). */
export const fallSpeed = (d: number, rhoS: number, rho: number, visc: number, g: number): number => { const R = (rhoS - rho) / rho, nu = visc / rho; return R * g * d * d / (18 * nu + Math.sqrt(0.75 * R * g * d ** 3)); };
/** Grain width that turbulence of this friction speed just holds up (Rouse number 2.5), m. DERIVED by halving. */
export function floats(us: number, rhoS: number, rho: number, visc: number, g: number): number { let a = 1e-7, b = 0.1; for (let i = 0; i < 40; i++) { const m = Math.sqrt(a * b); if (fallSpeed(m, rhoS, rho, visc, g) > us) b = m; else a = m; } return a; }
/** Roundness 0..1 after x km (saturating; Sternberg-like wear). Range km for this rock strength: soft sandstone few, limestone ten, quartzite over a hundred (orders PRIOR; weak rock wears faster by up to two orders, Attal and Lave 2009, SEARCH). Water ice rounds within a few km (Titan tumbler, SEARCH). */
export const rounded = (km: number, strength: number): number => 1 - Math.exp(-km / (0.12 * strength ** 1.7));
/** Grain width after x km: exponential fining, 0.02 a km in the field, mostly by sorting (Sternberg 1875; field one to two orders faster than wear, SEARCH). */
export const fined = (d0: number, km: number, a = 0.02): number => d0 * Math.exp(-a * km);

// ---- decay by liquid
/** Speed of chemical decay over that at 10 C with 1 m a year of run-off: activation energy 60 kJ/mol (White and Blum 1995, SEARCH: 59 to 63), with run-off to the 0.65 (PRIOR). */
export const decay = (T: number, runoff: number, l: Liquid): number => (runoff > 0 ? l.solvent * Math.exp(-60000 / GAS * (1 / T - 1 / 283)) * runoff ** 0.65 : 0);
/** Weathered rind, m: 0.1 to 0.3 mm a thousand years in the wet tropics (Guadeloupe, SEARCH), grows as a line then slows as a root past about 20 mm (Sak and others 2004, both forms, SEARCH). */
export const rind = (rate: number, years: number, react: number): number => { const x = 3.5e-8 * rate * react * years; return x < 0.02 ? x : 0.02 * Math.sqrt(2 * x / 0.02 - 1); };
/** Soil depth at balance: made at P0 exp(-h / 0.5 m), lost at E (Heimsath and others 1997, SEARCH: 53 m a million years bare, 7 under a metre). */
export const soilDepth = (P0: number, E: number, most = 4): number => clamp(0.5 * Math.log(Math.max(P0 / Math.max(E, 1e-9), 1)), 0, most);
export const SOIL_P0 = 53e-6;

// ---- coats
/** Black varnish, micron: 0.6 to 2 a thousand years over long times (Liu and Broecker 2000, SEARCH), full near 200. Needs dust, a little moisture, and a face that wears slower than it grows. */
export const varnish = (years: number, damp: number, dust: number, wear: number): number => Math.min(200, 1e-3 * years * damp * dust) / (1 + (wear / 2e-9) ** 1.0);
/** Lime crust or salt left by drying, m: what the ground water carries over what goes up into the air. 0.3 kg/m3 of salts in desert basins (PRIOR). */
export const evaporite = (evap: number, years: number, salts: number): number => evap * years * 0.3 * salts / 2100;

// ---- no air
/** Depth of broken soil after t years at this rate of hits: medians of 3 to 9 m over mare ages (2025 study, SEARCH), 5 m at 3.5e9; growth limits itself (Quaide and Oberbeck 1975, SEARCH), power 0.6 (OURS). */
export const regolith = (t: number, hits: number): number => 5 * (t * hits / 3.5e9) ** 0.6;
/** Years by which half the stones of width D are broken. 1.9 to 22 million for 10 g to 10 kg (Horz and others 1975, SEARCH), then five times quicker over 1 m (Basilevsky and others 2013: 40 to 80 million over 2 m, SEARCH). */
export const stoneLife = (D: number, hits: number): number => { const m = 1500 * D ** 3 * 1000, t = 1.9e6 * (m / 10) ** 0.354; return t / (D > 1 ? 5 : D > 0.2 ? 1 + 4 * (D - 0.2) / 0.8 : 1) / Math.max(hits, 1e-9); };
/** Smallest crater that still forms, m: a stone must outweigh the air it sweeps up (DERIVED), and digs a pit some 12 times its own width (PRIOR). */
export const leastCrater = (column: number): number => 12 * column / 3000;
/** Darkening of airless soil 0..1: full in some 1e8 yr at Earth's distance (PRIOR). */
export const mature = (t: number, hits: number): number => 1 - Math.exp(-t * hits / 1e8);
/** Sandblast by dust-sized hits: rounding, 0.5 mm a million years (PRIOR). */
export const dustWear = (t: number, hits: number): number => 5e-10 * t * hits;
