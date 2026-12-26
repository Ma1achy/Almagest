// The planet as a record of plain physical numbers, the rule that says whether rock life arises on it, the cause of its dark, and its regions by density.
// The rule reads the record and nothing else: no name, no list of planets.
import { ATM, type Air, air, column, density, sinks } from './air.ts';
export interface Rec {
  seed: number; /** kg, m, s */ mass: number; radius: number; day: number; /** sunlight at the top, W/m2, and the star's heat, K */ flux: number; teff: number;
  /** mean warmth at the ground, K; pressure on the plain, Pa; shares of the gases by number */ T: number; p: number; gas: Record<string, number>;
  /** water anywhere, kg per m2 of ground */ water: number; /** heat from inside, W/m2 */ inner: number; /** fresh melt a year for each m2, kg */ melt: number; /** field at the ground, T */ field: number;
  /** fine dark dust held up in the whole height of the air, kg/m2; its grain, m */ dust: number; grain: number; /** depth of the deepest basins under the plain, m */ basin: number;
  imaginedLife?: boolean;
}
const G = 6.674e-11;
export const pull = (w: Rec): number => G * w.mass / w.radius ** 2;
/** The world of this job. 1.7 Earth radii and 5.8 masses give 2 g with an Earth-like make-up. */
export const HOME: Rec = { seed: 7, mass: 5.8 * 5.972e24, radius: 1.7 * 6.371e6, day: 6 * 3600, flux: 260, teff: 4300, T: 483, p: 103 * ATM, gas: { CO2: 0.985, SO2: 0.0004, CO: 0.003, H2: 0.0006, Ar: 0.011 }, water: 0.02, inner: 0.9, melt: 6, field: 1.9e-4, dust: 0.05, grain: 1.0e-6, basin: 9000 };
/** Why rock life cannot arise here, or null when it can. Limits: the brief of this job; each has its cause beside it. */
export function unfit(w: Rec): string | null {
  const g = pull(w) / 9.81, co2 = (w.gas.CO2 ?? 0) * w.p / ATM;
  if (g < 1.5) return 'too light: its air would not thicken fast enough with depth';
  if (w.water > 1) return 'water breaks silicone chains';
  if (co2 < 100) return 'too little carbon dioxide to dissolve anything';
  if (w.T < 423) return 'too cool: silicones and minerals react too slowly'; if (w.T > 573) return 'silicone chains come apart faster than they are mended';
  if (w.melt < 0.5 || w.inner < 0.25) return 'no fire below, so nothing to eat';
  if ((w.gas.O2 ?? 0) * w.p > 1e4) return 'oxygen would burn the chains to sand'; return null;
}
/** The only place where the question is asked. Off unless the switch is on. */
export const livesHere = (w: Rec): boolean => !!w.imaginedLife && unfit(w) === null;
export const lineage = 'independent';
/** Quarry for Astrophage: how much carbon dioxide lies over each square metre, kg. */
export const quarry = (w: Rec): number => (w.gas.CO2 ?? 0) * w.p / pull(w);
/** Nitrogen kills the predator of Astrophage; this air has none unless the record says so. Pa. */
export const nitrogen = (w: Rec): number => (w.gas.N2 ?? 0) * w.p;
/** Share of sunlight that comes down through dust (two-stream; dark ash throws back .7 of what it meets, forward by .7) and clear gas (a tenth). */
export function daylight(w: Rec): { depth: number; share: number; watts: number } { const tau = 3 * w.dust / (2 * 2900 * w.grain), om = 0.7, k = Math.sqrt(3 * (1 - om) * (1 - 0.7 * om)), share = 0.1 * Math.exp(-k * tau); return { depth: tau, share, watts: share * w.flux }; }
/** How long the dust stays up, s, and how much must be thrown up again each year to keep the dark, kg/m2. */
export function dusk(w: Rec): { stays: number; feed: number } { const g = pull(w), q = air(w.T, w.p), H = 8.314 * w.T / (0.044 * g), stays = H / sinks(q, w.grain, 2900, g); return { stays, feed: w.dust / stays * 3.156e7 }; }
export const airAt = (w: Rec, depth: number): Air => column(w.T, w.p, pull(w), depth);
/** Dissolving power for silicones goes with density to about the fourth power (Chrastil's law, exponent OURS), 1 at 600 kg/m3. */
export const dissolves = (rho: number): number => (rho / 600) ** 4;
/** Living mass, 0..1: food from vents times what the air can carry; a limit in density and not a height on a map. */
export const lush = (rho: number, vents: number): number => { const s = dissolves(rho); return vents / (vents + 0.15) * s / (s + 0.03); };
export type Region = 'plain' | 'slope' | 'basin' | 'deep'; export const region = (rho: number): Region => rho < 170 ? 'plain' : rho < 330 ? 'slope' : rho < 650 ? 'basin' : 'deep';
/** The dead become ground. A people of `heads` on each km2 that live `years` leaves heads / years bodies a year; each is `solid` m3 of stone (makers/alien/old/life-core/lith.ts), and lies with a third of gaps.
 *  They go to die where others lie, so the bodies of `land` km2 make one hill, a cone of slope 1 in 1.7 (OURS: loose blocks rest at 35 degrees, less for the roll). */
export function ancestors(heads: number, years: number, land: number, age: number, solid = 0.62): { lives: number; volume: number; high: number; wide: number } {
  const lives = heads * land * age / years, volume = lives * solid * 1.5, k = 1.7, high = Math.cbrt(3 * volume / (Math.PI * k * k)); return { lives, volume, high, wide: k * high };
}
/** Heads that food allows on each km2: `lush` 0..1, at most 40, since each eats some 9 kg of fresh mineral a year for each 100 kg it weighs (OURS). */
export const heads = (green: number): number => 40 * green;
export { density };
