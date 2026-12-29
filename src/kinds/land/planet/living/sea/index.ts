// source: sea-maker/
import { half } from '../../data';
import type { SeaPlan } from '../../sea/plan';
import type { Made } from './plan';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';
import type { WaveWindView } from '../../../../../makers/land/weather';

export function seaPlan(m: Made, gravity: number, tension: number, radiusM: number, wind: SeaPlan['wind']): SeaPlan {
  return { n: Math.sqrt(m.amp.length / 2 / m.bands.length), bands: m.bands, foamBands: breaking(m), amp: m.amp, table: m.table, lie: m.lie, Hs: m.height, depth: 1e9, along: 0.55, choppy: m.choppy, g: gravity, tension, index: 1.34, water: [0, 0, 0], soak: [0, 0, 0], bubble: [0, 0, 0],
    foam: { on: false, sg: 0, streak: 0, dir: 0, n: 8, levels: [] }, wind, R: radiusM };
}
export function breaking(m: Pick<Made, 'bands' | 'peak'>): number { const least = Math.min(Math.max(0.05 * 2 * Math.PI / m.peak, 0.6), 8); return m.bands.filter(b => 2 * Math.PI / b.k0 > 2 * least).length; }
export function windPage({ speed10mMS, gustSpeedMS, eastMS, northMS }: WaveWindView): Uint16Array<ArrayBuffer> {
  const page = new Uint16Array(32);
  const horizontalMS = Math.hypot(eastMS, northMS) || 1;
  const strengths = [half(speed10mMS), half(gustSpeedMS), 0, 0];
  const direction = [half(eastMS / horizontalMS), half(northMS / horizontalMS), 0, 0];
  for (let i = 0; i < 4; i++) {
    page.set(strengths, 4 * i);
    page.set(direction, 16 + 4 * i);
  }
  return page;
}

// source: core/water SEA
export const OLD_WATER = { chl: 0.12, silt: 0, chalk: 0, cdom: 0 };
export interface WavePlane { east: Vector3; north: Vector3; at: [number, number]; wind: [number, number, number, number] }
