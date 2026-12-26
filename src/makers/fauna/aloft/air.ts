/** What each air allows: lift, fall, flight, warmth, food. SI units. No world is named in a rule; the table at the end only holds numbers.
 *  EXACT given its inputs: gas law, buoyancy, buckling, level flight. APPROXIMATE: heat loss, drag, light with depth. OURS: shares marked so. */
export const R = 8.314462, SIGMA = 5.670374e-8, KB = 1.380649e-23;
export interface Air {
  name: string; /** m/s2 */ g: number; /** g/mol */ mu: number; /** heat capacity of a mole over R */ cp: number;
  /** a place on the adiabat, bar and K, and the slope dlnT/dlnp */ p0: number; T0: number; nabla: number;
  /** where life is asked for, bar */ at: number[]; /** star's light at the top, mean over day and night, W/m2, and its colour, K */ flux: number; star: number;
  /** optical depth of cloud and gas above one bar of air, and that added for each further e-fold of pressure */ depth: number; more: number;
  /** eddy mixing m2/s, storm updraught m/s, wind change m/s per m */ mix: number; rise: number; shear: number;
  /** heat carried up by moving air, W/m2 */ convect: number; /** all energy of lightning, W/m2 */ bolts: number;
  /** liquid in the cloud and its density; '' for none */ drop: string; rhoDrop: number; /** water activity, 0..1 */ wet: number; /** viscosity at 300 K, Pa s */ eta: number; /** heat conduction at 300 K, W/m/K */ k: number;
}
export const bar = 1e5;
export const heat = (a: Air, p: number): number => Math.max(a.T0 * (p / a.p0) ** a.nabla, 60);
export const rho = (a: Air, p: number, mu = a.mu, T = heat(a, p)): number => (p * bar * mu * 1e-3) / (R * T);
export const eta = (a: Air, T: number): number => a.eta * (T / 300) ** 0.7;
export const scaleHeight = (a: Air, p: number): number => (R * heat(a, p)) / (a.mu * 1e-3 * a.g);
/** Light left at a level: two-stream slab, tau scaled for forward scattering, W/m2 */
export const light = (a: Air, p: number): number => { const t = Math.max(0, a.depth + a.more * Math.log(p)); return a.flux / (1 + 0.75 * 0.18 * t) * Math.exp(-0.02 * t); };

// ------------------------------------------------------------ lift
/** kg each cubic metre can carry: pure gas of molar mass m, or the air itself, warmer by dT */
export const lift = (a: Air, p: number, m = a.mu, dT = 0): number => rho(a, p) - rho(a, p, m, heat(a, p) + dT);
/** Radius of a sphere that just floats: skin kg/m2, load = all other mass over skin mass */
export const floatRadius = (skin: number, up: number, load = 1): number => up > 0 ? (3 * skin * (1 + load)) / up : Infinity;
/** Warming of a big dark float by light, K. Heat leaves by natural convection on both faces and by infrared. */
export function warming(a: Air, p: number, absorb = 0.9): number {
  const T = heat(a, p), q = light(a, p) * absorb / 4, r = rho(a, p), nu = eta(a, T) / r, k = a.k * (T / 300) ** 0.7, al = k / (r * a.cp * R / (a.mu * 1e-3)); let d = 1;
  for (let i = 0; i < 60; i++) { const h = 0.5 * 0.1 * k * ((a.g * d) / (T * nu * al)) ** (1 / 3) + 4 * 0.5 * SIGMA * T ** 3; d = 0.5 * d + 0.5 * q / h; } return d;
}
/** Heat a great float loses through each m2 to stay dT warmer than the air, W/m2: still air on both faces and infrared. Against `larder().made` this says whether living heat could hold a body up. */
export function holdWarm(a: Air, p: number, dT: number): number { const T = heat(a, p), r = rho(a, p), nu = eta(a, T) / r, k = a.k * (T / 300) ** 0.7, al = k / (r * a.cp * R / (a.mu * 1e-3)); return dT * (0.05 * k * ((a.g * dT) / (T * nu * al)) ** (1 / 3) + 2 * SIGMA * T ** 3); }
/** Work to pick pure hydrogen out of the air, J for each mole kept (least work, reversible) */
export const refine = (T: number, share: number): number => -R * T * Math.log(share);
/** Vacuum cells. A bare sphere floats if t/R <= rho/(3 s) and stands if 2E(t/R)^2/sqrt(3(1-n^2)) >= p. Returns need/have: under 1 it holds, `knock` is the share of the ideal strength real shells reach. */
export const vacuum = (a: Air, p: number, E: number, s: number, knock = 1): number => { const t = rho(a, p) / (3 * s); return (p * bar) / (knock * 2 * E * t * t / Math.sqrt(3 * (1 - 0.2 ** 2))); };
/** The same with skins either side of a light core (sandwich): a third of the mass in each part, core 2 % dense. Known idea (Akhmeteli and Gavrilin); numbers ours. */
export const vacuumSandwich = (a: Air, p: number, E: number, s: number, knock = 1): number => { const m = rho(a, p) / 3, tf = m / 3 / s, h = m / 3 / (0.02 * s); return (p * bar) / (knock * 2 * E * tf * h * 2 / Math.sqrt(1 - 0.2 ** 2)); };
export const STUFF = { diamond: [1.05e12, 3520], 'boron carbide': [4.6e11, 2520], 'silicon carbide': [4.3e11, 3210], silica: [7.2e10, 2200], nacre: [7e10, 2700], chitin: [7e9, 1400], cellulose: [1.3e11, 1500] } as const;

// ------------------------------------------------------------ fall and rise
/** Speed at which a ball of radius r (m) and density s falls: Stokes with slip, then drag rising to .47 */
export function fall(a: Air, p: number, r: number, s: number): number {
  const T = heat(a, p), d = rho(a, p), e = eta(a, T), free = (e / (p * bar)) * Math.sqrt(Math.PI * R * T / (2 * a.mu * 1e-3)), slip = 1 + 1.26 * free / r; let v = (2 * (s - d) * a.g * r * r * slip) / (9 * e);
  for (let i = 0; i < 80; i++) { const Re = Math.max(2 * r * v * d / e, 1e-9), cd = 24 / Re * (1 + 0.15 * Re ** 0.687) + 0.42 / (1 + 42500 * Re ** -1.16); v = 0.5 * v + 0.5 * Math.sqrt((8 * r * (s - d) * a.g * slip) / (3 * d * cd)); } return v;
}
/** Days aloft in a layer H thick: falling through it against mixing. Mixing wins while v H < K. */
export function aloft(a: Air, p: number, r: number, s: number, H = 0.5 * scaleHeight(a, p)): number { const v = fall(a, p, r, s), Pe = v * H / a.mix; return (Pe < 1e-3 ? H * H / (2 * a.mix) : (H / v) * (1 - (1 - Math.exp(-Pe)) / Pe)) / 86400; }
/** Largest ball that a storm's updraught still lifts, m */
export function lofted(a: Air, p: number, s: number, up = a.rise): number { let lo = 1e-7, hi = 10; for (let i = 0; i < 60; i++) { const m = Math.sqrt(lo * hi); if (fall(a, p, m, s) < up) lo = m; else hi = m; } return lo; }

// ------------------------------------------------------------ flight
export interface Flyer { mass: number; /** m2 */ wing: number; /** lift coefficient, lift over drag */ cl?: number; ld?: number }
export function fly(a: Air, p: number, f: Flyer) { const w = f.mass * a.g, v = Math.sqrt((2 * w) / (rho(a, p) * f.wing * (f.cl ?? 1))), power = w * v / (f.ld ?? 12); return { speed: v, power, perKg: power / f.mass, sink: v / (f.ld ?? 12) }; }
/** Largest animal that keeps itself up by muscle: power for each kg falls as m^-1/4 (say 12 W/kg at 1 kg, OURS after birds), need rises as m^1/6 */
export function heaviest(a: Air, p: number, ld = 14): number { let m = 1e-6; while (m < 1e7) { const f = fly(a, p, { mass: m, wing: 0.18 * m ** (2 / 3), ld }); if (f.perKg > 12 * m ** -0.25) break; m *= 1.05; } return m; }

// ------------------------------------------------------------ food
/** Share of each source that ends in bodies, OURS after Earth: half of light is of use, 1 % of that is kept; 1 % of lightning's energy makes food and half is found */
export const KEEP = { light: 0.5 * 0.01, bolts: 0.01 * 0.5, shear: 1e-4, step: 0.1 }, DRY = 17e6;
export interface Larder { light: number; bolts: number; wind: number; /** W/m2 kept as food */ made: number; /** dry g/m2 standing: makers that live `days`, then grazers and hunters a tenth each with longer lives */ makers: number; grazers: number; hunters: number }
export function larder(a: Air, p: number, days = 10): Larder { const l = light(a, p) * KEEP.light, b = a.bolts * KEEP.bolts, w = a.convect * KEEP.shear, made = l + b + w, s = made * 86400 / DRY * 1e3; return { light: l, bolts: b, wind: w, made, makers: s * days, grazers: s * KEEP.step * 40, hunters: s * KEEP.step ** 2 * 60 }; }
/** W/m2 of drogue area that a body pair gains from two winds `span` metres apart */
export const shearPower = (a: Air, p: number, span: number): number => { const v = Math.min(a.shear * span, 60); return (2 / 27) * rho(a, p) * v ** 3 * 1.2; };

// ------------------------------------------------------------ the question
export interface Verdict { ok: boolean; why: string; p: number; T: number }
/** Could anything we can imagine with a liquid live here, floating? Heat 180 to 395 K for some liquid, wet enough, food enough. */
export function live(a: Air, p: number): Verdict {
  const T = heat(a, p), m = larder(a, p).made; const no = (why: string): Verdict => ({ ok: false, why, p, T });
  if (!a.drop) return no('no liquid ever forms'); if (a.drop === 'water' && T > 395) return no('too hot'); if (a.drop === 'water' && T < 253) return no('frozen'); if (a.drop === 'acid' && (T > 395 || T < 263)) return no('too hot or too cold for the drops');
  if (a.drop === 'methane' && (T > 115 || T < 80)) return no('methane boils or freezes'); if (a.wet < 0.585 && a.drop !== 'methane') return no('too dry: water activity ' + a.wet); if (m < 1e-7) return no('nothing to live on'); return { ok: true, why: a.drop === 'methane' ? 'only if life can use methane' : 'mild, wet, fed', p, T };
}
const H2 = { eta: 8.9e-6, k: 0.17, cp: 3.4 }, CO2 = { eta: 1.5e-5, k: 0.017, cp: 4.5 }, N2 = { eta: 1.8e-5, k: 0.026, cp: 3.5 };
/** Sources of the numbers: docs/objects/cloud-life.md, section 3. */
export const AIRS: Record<string, Air> = {
  venus: { name: 'Venus as it is', g: 8.87, mu: 43.4, ...CO2, p0: 1, T0: 348, nabla: 0.18, at: [0.5, 1, 2], flux: 650, star: 5772, depth: 25, more: 8, mix: 30, rise: 3, shear: 3e-3, convect: 40, bolts: 1e-6, drop: 'acid', rhoDrop: 1800, wet: 0.004 },
  wetVenus: { name: 'Venus-like, wetter', g: 8.6, mu: 40.5, ...CO2, p0: 1, T0: 318, nabla: 0.18, at: [0.5, 1, 2], flux: 520, star: 5772, depth: 22, more: 8, mix: 30, rise: 6, shear: 3e-3, convect: 60, bolts: 3e-4, drop: 'acid', rhoDrop: 1300, wet: 0.72 },
  jovian: { name: 'Jupiter-like', g: 24.8, mu: 2.3, ...H2, p0: 1, T0: 166, nabla: 0.3, at: [1, 5, 8], flux: 12.6, star: 5772, depth: 16, more: 24, mix: 1000, rise: 100, shear: 1e-3, convect: 7.5, bolts: 3e-4, drop: 'water', rhoDrop: 1000, wet: 0.9 },
  neptunian: { name: 'warm sub-Neptune', g: 12, mu: 3.1, ...H2, p0: 1, T0: 288, nabla: 0.27, at: [0.5, 1, 3], flux: 340, star: 3500, depth: 14, more: 18, mix: 300, rise: 40, shear: 2e-3, convect: 60, bolts: 3e-4, drop: 'water', rhoDrop: 1000, wet: 0.95 },
  titanian: { name: 'Titan-like', g: 1.352, mu: 27.6, ...N2, p0: 1.45, T0: 94, nabla: 0.2, at: [0.5, 1, 1.45], flux: 2.6, star: 5772, depth: 6, more: 2, mix: 0.5, rise: 5, shear: 1e-3, convect: 0.05, bolts: 0, drop: 'methane', rhoDrop: 450, wet: 0 },
  thick: { name: 'thick-aired small rock', g: 4.4, mu: 30, ...N2, p0: 4, T0: 300, nabla: 0.24, at: [1, 2, 3], flux: 300, star: 5400, depth: 8, more: 3, mix: 30, rise: 12, shear: 2e-3, convect: 60, bolts: 5e-4, drop: 'water', rhoDrop: 1000, wet: 0.98 },
  moon: { name: 'low-gravity moon with air', g: 1.8, mu: 29, ...N2, p0: 1.2, T0: 289, nabla: 0.24, at: [0.3, 0.7, 1.2], flux: 240, star: 5772, depth: 6, more: 2, mix: 60, rise: 8, shear: 1e-3, convect: 50, bolts: 2e-4, drop: 'water', rhoDrop: 1000, wet: 0.97 },
  dwarf: { name: 'cold brown dwarf', g: 100, mu: 2.3, ...H2, p0: 1, T0: 200, nabla: 0.3, at: [1, 4, 8], flux: 0, star: 0, depth: 10, more: 20, mix: 1000, rise: 120, shear: 1e-3, convect: 220, bolts: 1e-2, drop: 'water', rhoDrop: 1000, wet: 0.9 },
};
/** One line a level, for the document. */
export function table(): string[] {
  const n = (x: number, d = 2) => !isFinite(x) ? '-' : x >= 1000 ? x.toExponential(1) : +x.toPrecision(d) + ''; const o: string[] = [];
  for (const a of Object.values(AIRS)) for (const p of a.at) { const T = heat(a, p), v = live(a, p), L = larder(a, p), pure = lift(a, p, 2.016), dT = warming(a, p), man = fly(a, p, { mass: 90, wing: 6 }), air = a.mu > 20 ? lift(a, p, 28.8) : NaN;
    o.push([a.name, n(p), n(T, 3), n(rho(a, p)), n(light(a, p)), n(pure), n(air), n(dT), n(floatRadius(0.1, pure)), n(floatRadius(5, pure)), n(man.speed), n(man.power), n(heaviest(a, p)), n(aloft(a, p, 1e-6, a.rhoDrop)), n(1e3 * lofted(a, p, a.rhoDrop)), n(L.makers), n(L.grazers), v.ok ? 'yes: ' + v.why : 'no: ' + v.why].join(' | ')); } return o;
}
