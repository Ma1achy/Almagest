// The old maker's own text (cloud/studio-life d31d98f8d, photoreal/tools/objects/other-life/matter.ts): its table for the old tracer is gone, each substance becomes a material of the engine. Do not edit; ask it from outside.
// Substances of other life by wavelength. A substance is a rule from micrometres to loss, scatter, index and glow-power; the band of a picture only chooses which three wavelengths are asked.
// Numbers: SEARCH where the document names a source, else PRIOR (memory) or OURS. Nothing here is a colour picked for its looks.
import { Scene, clamp, mix, smooth } from '../living-ground/kit.ts';
import { stuffMaterial } from '../../stuff';
type V3 = [number, number, number];
export type Band = 'visible' | 'near' | 'heat';
export const BANDS: Record<Band, { um: V3; wide: number }> = { visible: { um: [0.61, 0.55, 0.465], wide: 0.07 }, near: { um: [1.05, 0.9, 0.78], wide: 0.06 }, heat: { um: [12, 10.5, 8.8], wide: 0.06 } };
export type Law = number | ((um: number) => number);
/** 0 dull, 1 clear body, 2 metal under a film, 3 cloud, 4 film. See ../../stuff.ts. */
export interface Stuff { skin: 0 | 1 | 2 | 3 | 4; refl?: Law; refl2?: Law; tran?: Law; patch?: number; sharp?: number; rough?: number; ior?: number; lose?: Law; scat?: Law; g?: number; flow?: number; lines?: number; bump?: number; grain?: number; n?: Law; k?: Law; filmN?: number; filmK?: Law; line?: Law; plate?: number; inside?: number; crust?: number; /** Share of a black body's heat it gives in the thermal band. */ eps?: Law }
export const ask = (l: Law | undefined, um: number, d = 0): number => l === undefined ? d : typeof l === 'number' ? l : l(um);
/** Scene with a table of substances beside it; for the engine each is a material by its laws (../../stuff.ts). */
export class World extends Scene {
  band: Band; readonly rows = new Map<number, Stuff>(); constructor(band: Band = 'visible') { super(); this.band = band; }
  /** Ground and sheets of water that `lay` of land.ts was asked for: the engine makes them. */ readonly lays: Laid[] = [];
  stuff(name: string, f: () => Stuff): number { let made: Stuff | undefined; const i = this.material(name, () => { made = f(); return stuffMaterial(made); }); if (made) this.rows.set(i, made); return i; }
}
export interface Laid { h: (x: number, y: number) => number; mat: (x: number, y: number, z: number) => number; tone?: (x: number, y: number) => V3; far?: number }
/** Loss that climbs toward the blue, as iron, tar and most pigments give: a at .55 um, falling by e over w um. */
export const brown = (a: number, w = 0.06) => (u: number): number => a * Math.exp(-(u - 0.55) / w);
/** A band of loss round one wavelength. */
export const dip = (a: number, at: number, w: number) => (u: number): number => a * Math.exp(-(((u - at) / w) ** 2));
export const sum = (...l: Law[]) => (u: number): number => l.reduce<number>((s, x) => s + ask(x, u), 0);
export const steps = (q: [number, number][]) => (u: number): number => { if (u <= q[0]![0]) return q[0]![1]; for (let i = 1; i < q.length; i++) if (u <= q[i]![0]) { const [a, b] = [q[i - 1]!, q[i]!]; return a[1] + (b[1] - a[1]) * (u - a[0]) / (b[0] - a[0]); } return q[q.length - 1]![1]; };
/** Scatter by things smaller than the wave (p 4) to much larger (p 0); a at .55 um. */
export const mist = (a: number, p = 1.2) => (u: number): number => a * (u / 0.55) ** -p;
export const GLASS_EPS = steps([[8, 0.92], [8.8, 0.62], [9.4, 0.55], [10.5, 0.84], [12, 0.93]]); // silica sends back most near 9 um
/** Sulphur's edge of loss moves to the red as it warms: 2.63 eV at 300 K, 1.1e-3 eV a kelvin less (PRIOR), tail of .055 eV widening with heat. Per metre. */
export const sulphurLoss = (T: number) => (u: number): number => clamp(3e4 * Math.exp((1.2398 / u - (2.63 - 1.1e-3 * (T - 300))) / (0.045 + 5e-5 * (T - 300))), 0.3, 4e5);
/** Free electrons in ammonia: a wide band at 1.5 um whose tail makes thin solutions deep blue (KNOWN; shape PRIOR). */
export const electron = (a: number) => (u: number): number => a * Math.exp(-(((1 / u - 1 / 1.5) / 0.62) ** 2));
export { clamp, mix, smooth };
/** Thickness of an oxide laid down by a voltage, nm: about 2 nm a volt (tantalum and niobium; PRIOR). */
export const film = (volts: number): number => 2 * volts;
