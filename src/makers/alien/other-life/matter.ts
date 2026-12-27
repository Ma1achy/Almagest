// source: cloud/studio-life d31d98f8d other-life/matter.ts
import { Scene, clamp, mix, smooth } from '../living-ground/kit.ts';
import { stuffMaterial } from '../stuff';
type V3 = [number, number, number];
export type Band = 'visible' | 'near' | 'heat';
export const BANDS: Record<Band, { um: V3; wide: number }> = { visible: { um: [0.61, 0.55, 0.465], wide: 0.07 }, near: { um: [1.05, 0.9, 0.78], wide: 0.06 }, heat: { um: [12, 10.5, 8.8], wide: 0.06 } };
export type Law = number | ((um: number) => number);
export interface Stuff { skin: 0 | 1 | 2 | 3 | 4; refl?: Law; refl2?: Law; tran?: Law; patch?: number; sharp?: number; rough?: number; ior?: number; lose?: Law; scat?: Law; g?: number; flow?: number; lines?: number; bump?: number; grain?: number; n?: Law; k?: Law; filmN?: number; filmK?: Law; line?: Law; plate?: number; inside?: number; crust?: number;   eps?: Law }
export const ask = (l: Law | undefined, um: number, d = 0): number => l === undefined ? d : typeof l === 'number' ? l : l(um);
export class World extends Scene {
  band: Band; readonly rows = new Map<number, Stuff>(); constructor(band: Band = 'visible') { super(); this.band = band; }
    readonly lays: Laid[] = [];
  stuff(name: string, f: () => Stuff): number { let made: Stuff | undefined; const i = this.material(name, () => { made = f(); return stuffMaterial(made); }); if (made) this.rows.set(i, made); return i; }
}
export interface Laid { h: (x: number, y: number) => number; mat: (x: number, y: number, z: number) => number; tone?: (x: number, y: number) => V3; far?: number }
/** Loss that climbs toward the blue, as iron, tar and most pigments give: a at .55 um, falling by e over w um. */
export const brown = (a: number, w = 0.06) => (u: number): number => a * Math.exp(-(u - 0.55) / w);
export const dip = (a: number, at: number, w: number) => (u: number): number => a * Math.exp(-(((u - at) / w) ** 2));
export const sum = (...l: Law[]) => (u: number): number => l.reduce<number>((s, x) => s + ask(x, u), 0);
export const steps = (q: [number, number][]) => (u: number): number => { if (u <= q[0]![0]) return q[0]![1]; for (let i = 1; i < q.length; i++) if (u <= q[i]![0]) { const [a, b] = [q[i - 1]!, q[i]!]; return a[1] + (b[1] - a[1]) * (u - a[0]) / (b[0] - a[0]); } return q[q.length - 1]![1]; };
/** Scatter by things smaller than the wave (p 4) to much larger (p 0); a at .55 um. */
export const mist = (a: number, p = 1.2) => (u: number): number => a * (u / 0.55) ** -p;
export const GLASS_EPS = steps([[8, 0.92], [8.8, 0.62], [9.4, 0.55], [10.5, 0.84], [12, 0.93]]);
// source: ESTIMATE, sulphur band edge 2.63 eV at 300 K (1/m)
export const sulphurLoss = (T: number) => (u: number): number => clamp(3e4 * Math.exp((1.2398 / u - (2.63 - 1.1e-3 * (T - 300))) / (0.045 + 5e-5 * (T - 300))), 0.3, 4e5);
// source: solvated electrons in ammonia at 1.5 um, ESTIMATE (shape)
export const electron = (a: number) => (u: number): number => a * Math.exp(-(((1 / u - 1 / 1.5) / 0.62) ** 2));
export { clamp, mix, smooth };
// source: ESTIMATE, Ta/Nb anodising ~2 nm/V
export const film = (volts: number): number => 2 * volts;
