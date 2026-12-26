// What a world is, as far as its ground cares. Names of planets are presets of this record and are never read by any process.
export const GAS = 8.314, DAY = 86400, YEAR = 3.156e7;
/** A substance that can be liquid at the surface. visc Pa s, heat of vaporising J/kg, freeze and critical temperature K, triple-point pressure Pa. */
export interface Liquid { freeze: number; crit: number; triple: number; rho: number; visc: number; Lv: number; M: number; /** how well it dissolves rock-forming salts, silicates and lime, water = 1 */ solvent: number }
export const LIQUID = {
  water: { freeze: 273.15, crit: 647, triple: 611, rho: 1000, visc: 1.2e-3, Lv: 2.5e6, M: 0.018, solvent: 1 },
  brine: { freeze: 250, crit: 647, triple: 100, rho: 1200, visc: 4e-3, Lv: 2.6e6, M: 0.02, solvent: 0.6 },
  methane: { freeze: 90.7, crit: 190.6, triple: 11700, rho: 450, visc: 1.8e-4, Lv: 5.1e5, M: 0.016, solvent: 0.02 },
} satisfies Record<string, Liquid>;
export interface World {
  crust?: import('../../../universe/elements').Inventory;
  /** m/s2 */ g: number; /** surface pressure Pa, 0 for none */ p: number; /** mean molar mass of the air, kg/mol */ mu: number; /** share of free oxygen */ o2: number;
  /** mean surface temperature K, and its swing from day to night and over the year on dry open ground (half of peak to peak), K */ T: number; dT: number; yT: number;
  /** length of a solar day and a year, s. Infinity: one face always to the star */ day: number; year: number; /** light at the ground at noon over Earth's */ sun: number; /** starlight temperature K */ star: number;
  /** the liquid that rains or once did, and how much falls, m a year (mean over the world) */ liquid: Liquid | null; rain: number; /** share of the last billion years in which that liquid was there */ wetPast: number;
  /** friction speed of strong winds, m/s, reached for about a hundredth of the time */ gust: number; /** crater-forming rate over the Moon's */ hits: number; /** time since the crust was last made new, yr */ age: number; /** heat from below, W/m2 */ heat: number; /** 0 none, 1 as on Earth */ life: number; /** salts in the ground water over Earth's desert basins */ salts: number;
  /** what fine airborne dust is made of, by mineral */ dust: Record<string, number>;
}
const DUST = { illite: 0.5, clay: 0.2, quartz: 0.2, goethite: 0.08 };
export const EARTH: World = { g: 9.81, p: 101325, mu: 0.029, o2: 0.21, T: 288, dT: 6, yT: 9, day: DAY, year: YEAR, sun: 1, star: 5772, liquid: LIQUID.water, rain: 0.9, wetPast: 1, gust: 0.7, hits: 1, age: 3e8, heat: 0.07, life: 1, salts: 1, dust: DUST };
export const WORLDS: Record<string, World> = {
  earth: EARTH,
  mars: { g: 3.71, p: 700, mu: 0.0433, o2: 0.001, T: 215, dT: 40, yT: 20, day: 88775, year: 5.94e7, sun: 0.55, star: 5772, liquid: LIQUID.water, rain: 0, wetPast: 0.05, gust: 1.9, hits: 2, age: 3.6e9, heat: 0.025, life: 0, salts: 3, dust: { haematite: 0.16, goethite: 0.26, illite: 0.25, augite: 0.2, albite: 0.13 } },
  airless: { g: 1.62, p: 0, mu: 0.004, o2: 0, T: 250, dT: 140, yT: 2, day: 2.55e6, year: YEAR, sun: 1.36, star: 5772, liquid: null, rain: 0, wetPast: 0, gust: 0, hits: 1, age: 3.5e9, heat: 0.02, life: 0, salts: 0, dust: { augite: 1 } },
  dense: { g: 8.9, p: 9.2e6, mu: 0.0434, o2: 0, T: 735, dT: 0.5, yT: 0.5, day: 1.01e7, year: 1.94e7, sun: 0.02, star: 5772, liquid: null, rain: 0, wetPast: 0, gust: 0.06, hits: 1, age: 5e8, heat: 0.05, life: 0, salts: 0, dust: { augite: 0.5, magnetite: 0.1, albite: 0.3, haematite: 0.05 } },
  titan: { g: 1.352, p: 146700, mu: 0.028, o2: 0, T: 94, dT: 0.3, yT: 1, day: 1.38e6, year: 9.3e8, sun: 0.001, star: 5772, liquid: LIQUID.methane, rain: 0.05, wetPast: 1, gust: 0.06, hits: 0.3, age: 5e8, heat: 0.005, life: 0, salts: 0, dust: { tholin: 0.6, graphite: 0.15 } },
  locked: { g: 11.5, p: 1.4e5, mu: 0.030, o2: 0.02, T: 271, dT: 2, yT: 1, day: Infinity, year: 9.6e5, sun: 0.12, star: 3050, liquid: LIQUID.water, rain: 0.35, wetPast: 1, gust: 1.0, hits: 1, age: 4e8, heat: 0.12, life: 0, salts: 1, dust: DUST },
};
export const airDensity = (w: World, T = w.T): number => w.p * w.mu / (GAS * T);
/** Mass of air over a square metre, kg: what a small meteorite has to get through. */
export const airColumn = (w: World): number => w.p / w.g;
/** Can the liquid stand at this temperature? Needs pressure over the triple point and a temperature between freezing and boiling (Clausius and Clapeyron). */
export function stands(w: World, T: number, l = w.liquid): boolean { if (!l || w.p <= l.triple || T < l.freeze || T > l.crit) return false; return w.p > boilP(l, T); }
export const boilP = (l: Liquid, T: number): number => l.triple * Math.exp(-l.Lv * l.M / GAS * (1 / T - 1 / l.freeze));
/** A world from what is truly free: gravity, air, light, liquid, length of day and age. The rest follows (each rule fitted to the worlds we know, DERIVED; errors within a factor of two there). */
export function derive(a: { g: number; p: number; mu: number; sun: number; star: number; liquid: Liquid | null; age: number; day: number; o2?: number; life?: number; albedo?: number; greenhouse?: number }): World {
  const teq = 278.5 * (a.sun * (1 - (a.albedo ?? 0.25))) ** 0.25, T = teq * (1 + (a.greenhouse ?? 0.13) * (a.p / 1e5) ** 0.35), col = a.p / a.g, rho = a.p * a.mu / (GAS * T);
  // swing: 140 K with no air, about 9 under Earth's 10 t/m2, 50 under Mars's 0.2; slow days swing more
  const dT = 140 / (1 + (col / 80) ** 0.55) * Math.min(3, (a.day / DAY) ** 0.25) * a.sun ** 0.5;
  // strong wind: the star's heat over the weight of the air, cube root. Gives 0.7 Earth, 2.3 Mars (1.9 used), 0.05 Venus, 0.04 Titan
  const gust = a.p > 1 ? 0.7 * (a.sun / (rho / 1.2)) ** (1 / 3) : 0, l = a.liquid; let w: World = { g: a.g, p: a.p, mu: a.mu, o2: a.o2 ?? 0, T, dT, yT: Math.min(12, 0.8 * dT), day: a.day, year: YEAR * a.sun ** -0.75, sun: a.sun, star: a.star, liquid: l, rain: 0, wetPast: l ? 1 : 0, gust, hits: 1, age: a.age, heat: 0.07 * (a.g / 9.81) * (4.5e9 / Math.max(a.age, 1e8)) ** 0.7, life: a.life ?? 0, salts: l ? 1 : 0, dust: { goethite: 0.1, augite: 0.35, illite: 0.3, albite: 0.25 } };
  // rain is limited by the heat that lifts it: 0.9 m a year on Earth
  if (l && stands(w, T)) w = { ...w, rain: 0.9 * a.sun * 2.5e9 / (l.Lv * l.rho) }; return w; }
