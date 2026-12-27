// source: cloud/wild-worlds a1f5b459d alien-lands/world.ts
import { type Vector3, sat, smooth } from '../living-ground/kit.ts';
import { eye } from '../living-ground/light.ts';
import type { World as Climate } from '../living-ground/plants/invent.ts';
export type Solvent = 'water' | 'ammonia' | 'methane';
export interface World {
  name: string; seed: number; /** m */ radius: number; /** m/s2 */ g: number; /** Light at the top of the air, W/m2, and temperature, K. */ stars: { flux: number; teff: number }[]; /** s */ day: number; locked: boolean;
  /** Air pressure at the ground, Pa; its density over Earth's; mean warmth of the place, C; swing over the year, C; wetness 0..1; steady wind 0..1. */ p0: number; air: number; T: number; swing: number; wet: number; wind: number; solvent: Solvent;
    field: number;   imaginedLife?: boolean;   imaginedLand?: boolean;
}
// source: ESTIMATE, melt/boil at 1 bar (K) and Hv (J/mol)
const LIQUID: Record<Solvent, [number, number, number]> = { water: [273.15, 373.12, 40660], ammonia: [195.4, 239.8, 23350], methane: [90.7, 111.6, 8190] };
// source: Clausius-Clapeyron with constant Hv (K)
export const boils = (s: Solvent, p: number): number => 1 / (1 / LIQUID[s][1] - 8.314 * Math.log(Math.max(p, 1) / 101325) / LIQUID[s][2]);
export function unfit(w: World): string | null {
  const K = w.T + 273.15, l = LIQUID[w.solvent]; if (w.p0 < 700) return 'no air to speak of'; if (K < l[0] - 12) return `${w.solvent} is frozen`; if (K > boils(w.solvent, w.p0)) return `${w.solvent} has boiled away`; if (w.T > 122) return 'hotter than any growth known'; if (w.wet < 0.03) return 'no liquid at the ground'; if (w.stars.reduce((a, s) => a + s.flux, 0) < 5) return 'too little light'; return null;
}
export const grows = (w: World): boolean => !!w.imaginedLife && unfit(w) === null;
export const lifts = (w: World): boolean => !!w.imaginedLand && w.field > 0.05;
export const climate = (w: World): Climate => ({ T: w.T, swing: w.swing, wet: w.wet, wind: w.wind, g: w.g / 9.81, air: w.air, star: w.stars[0]!.teff, browse: 0.4 });
const earth: World = { name: 'earth', seed: 21, radius: 6.371e6, g: 9.81, stars: [{ flux: 1361, teff: 5772 }], day: 86400, locked: false, p0: 101325, air: 1, T: 14, swing: 14, wet: 0.6, wind: 0.2, solvent: 'water', field: 1 };
export const WORLDS: Record<string, World> = {
  earth, moon: { ...earth, name: 'moon', g: 1.62, p0: 1e-9, air: 0, wet: 0, T: -20, field: 0 }, mars: { ...earth, name: 'mars', g: 3.71, p0: 610, air: 0.016, T: -63, wet: 0.01, stars: [{ flux: 589, teff: 5772 }], field: 0.01 }, venus: { ...earth, name: 'venus', g: 8.87, p0: 9.2e6, air: 53, T: 464, wet: 0, stars: [{ flux: 2601, teff: 5772 }], field: 0 },
    holm: { ...earth, name: 'holm', seed: 404, radius: 4.6e6, g: 6.4, stars: [{ flux: 1240, teff: 5500 }], p0: 1.5e5, air: 1.7, T: 21, swing: 5, wet: 0.88, wind: 0.12, field: 9, day: 1.1e5 },
    sel: { ...earth, name: 'sel', seed: 77, g: 8.1, stars: [{ flux: 1500, teff: 6600 }], T: 7, swing: 25, wet: 0.24, wind: 0.35 },
    vesper: { ...earth, name: 'vesper', seed: 58, g: 7.2, stars: [{ flux: 900, teff: 3150 }], locked: true, day: 1.1e6, air: 1.5, p0: 1.4e5, T: 9, swing: 0, wet: 0.7, wind: 0.3 },
    lyre: { ...earth, name: 'lyre', seed: 90, g: 8.6, T: 17, wet: 0.22, wind: 0.65, air: 1.9, p0: 1.8e5, stars: [{ flux: 1350, teff: 5100 }] },
    rove: { ...earth, name: 'rove', seed: 33, g: 8.9, T: 19, wet: 0.95, wind: 0.4, stars: [{ flux: 1300, teff: 5900 }] },
    pane: { ...earth, name: 'pane', seed: 12, g: 9.4, T: 34, swing: 10, wet: 0.09, stars: [{ flux: 2050, teff: 7200 }] },
    keel: { ...earth, name: 'keel', seed: 65, g: 19.5, T: 15, wet: 0.7, air: 3.2, p0: 3e5, stars: [{ flux: 1200, teff: 4700 }] },
};
export const world = (n: string, o: Partial<World> = {}): World => ({ ...WORLDS[n]!, ...o });

/** Living light: photons given off by a square metre each second into each steradian, where the band peaks and how wide it is (half width at half height, nm). */
export interface Glow { photons: number; peak: number; width: number }
export const LUX = 1.28e5 / 19.6;
export function shine(q: Glow): Vector3 { const x: Vector3 = [0, 0, 0], s = q.width / 1.1774; let n = 0; for (let l = 395; l <= 720; l += 5) n += Math.exp(-0.5 * ((l - q.peak) / s) ** 2) * 5; for (let l = 395; l <= 720; l += 5) { const e = q.photons * Math.exp(-0.5 * ((l - q.peak) / s) ** 2) / n * 1.98645e-16 / l * 5, c = eye(l); for (let i = 0; i < 3; i++) x[i]! += 683 * e * c[i]!; }
  const c: Vector3 = [3.2406 * x[0] - 1.5372 * x[1] - 0.4986 * x[2], -0.9689 * x[0] + 1.8758 * x[1] + 0.0415 * x[2], 0.0557 * x[0] - 0.2040 * x[1] + 1.0570 * x[2]], y = x[1], low = Math.min(...c), t = low < 0 ? y / (y - low) : 1; return c.map(v => (y + (v - y) * t * 0.94) / LUX) as Vector3; }
/** Brightness to the eye, candela per square metre. */
export const candela = (q: Glow): number => { const c = shine(q); return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) * LUX; };
// source: Oliveira et al. 2015 (peaks), ESTIMATE (strengths)
export const GLOWS = { fungus: { photons: 1.6e14, peak: 526, width: 36 }, moss: { photons: 5e13, peak: 497, width: 30 }, vein: { photons: 1.1e14, peak: 478, width: 26 }, lure: { photons: 2.2e14, peak: 562, width: 34 }, ember: { photons: 1.4e14, peak: 598, width: 32 } } satisfies Record<string, Glow>;
export const flash = (t: number, rise = 0.12, fall = 1.6): number => (t < 0 ? 0 : (1 - Math.exp(-t / rise)) * Math.exp(-t / fall));
// source: Oliveira et al. 2015 (h: 0..1 of night)
export const nightly = (h: number): number => 0.15 + 0.85 * smooth(0, 0.18, h) * smooth(1, 0.82, h);
export { sat };
