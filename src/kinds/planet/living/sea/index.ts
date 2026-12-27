/** The sea of a living planet for the wave passes of kinds/planet/sea/pass.ts: the old makers' own (sea-maker/), and the wind of a place. Metres, the wind along x. */
import { half } from '../../data';
import type { SeaPlan } from '../../sea/pass';
import type { Made } from '../../../../makers/sea/plan';
import type { V3 } from '../../../../core/light/sunlight';

/** The plan of the passes from the sea that the old makers grew (makers/sea/plan.ts): waves alone, no foam. */
export function seaPlan(m: Made, gravity: number, tension: number, radiusM: number): SeaPlan {
  return { n: Math.sqrt(m.amp.length / 2 / m.bands.length), bands: m.bands, foamBands: breaking(m), amp: m.amp, table: m.table, lie: m.lie, Hs: m.height, depth: 1e9, along: 0.55, choppy: m.choppy, g: gravity, tension, index: 1.34, water: [0, 0, 0], soak: [0, 0, 0], bubble: [0, 0, 0],
    foam: { on: false, sg: 0, streak: 0, dir: 0, n: 8, levels: [] }, wind: { n: 2, levels: [[0, 0, 1e7]], data: new Uint16Array(32) }, R: radiusM };
}
/** How many of the longest bands break: breakers are a twentieth of the longest wave and up (makers/alien-seas/core/planet-ocean/src/views.rs). */
export function breaking(m: Pick<Made, 'bands' | 'peak'>): number { const least = Math.min(Math.max(0.05 * 2 * Math.PI / m.peak, 0.6), 8); return m.bands.filter(b => 2 * Math.PI / b.k0 > 2 * least).length; }
/** The wind of a place for the passes: its strength, and its way on the plane they work in. */
export function windPage(strong: number, x: number, y: number): Uint16Array<ArrayBuffer> {
  const o = new Uint16Array(32), l = Math.hypot(x, y) || 1;
  for (let i = 0; i < 4; i++) { o.set([half(strong), half(1.15 * strong), 0, 0], 4 * i); o.set([half(x / l), half(y / l), 0, 0], 16 + 4 * i); }
  return o;
}

// source: core/water SEA
export const OLD_WATER = { chl: 0.12, silt: 0, chalk: 0, cdom: 0 };
export interface WavePlane { east: V3; north: V3; at: [number, number]; wind: [number, number, number, number] }
