/** cloud/architecture: streets of many ways of building. The old maker laid its own ground, trees and hills as things; the world's land lies just under them. */
import type { V3 } from '../../craft/laid/scene';
import type { Scene } from '../old/living-ground/kit.ts';
import { lay } from '../old/architecture/architecture/street.ts';
import { STREETS } from '../old/architecture/architecture/views.ts';
import { quiet, type Family } from './family';

interface Street { seed: number; width: number; bend: number; slope: number; water?: boolean; soil: V3; green: V3; blades: number; left: { to: number }; right: { to: number }; eye: V3; look: V3; fov: number; view: Record<string, number | number[]> }
const DEG = 180 / Math.PI, WIDE = 1920, UNDER = 0.5, WATER = -0.95, streetOf = (view: string): Street => (STREETS as Record<string, () => Street>)[view]!();
export const streets: Family = {
  views: Object.keys(STREETS as object),
  record(view) {
    const s = streetOf(view), { eye: e, look: l } = s, way = [l[0] - e[0], l[1] - e[1], l[2] - e[2]] as const, y0 = e[1] - 20, y1 = Math.max(s.left.to, s.right.to) + 150;
    // Under the canal's own bed, so that the water over it shows.
    const shape = (x: number, y: number) => s.water && Math.abs(x - s.bend * y * y / 100) < s.width / 2 + 0.5 && y > y0 && y < y1 ? -3.2 : s.slope * y - UNDER;
    return {
      ground: { cause: { T: 11, swing: 14, wet: 0.5, soil: 0.9, age: 100, to: 60 }, seed: s.seed, swell: 0, hummock: 0, rough: 0, shape, ...s.water && { water: WATER } } as never,
      soil: s.soil.map((v, i) => v + (s.green[i]! - v) * 0.5 * s.blades) as [number, number, number], rock: null, herbs: [], eye: [e[0], e[1]], high: e[2] + UNDER, at: [...e] as [number, number, number],
      to: [Math.atan2(way[1], way[0]) * DEG, Math.atan2(way[2], Math.hypot(way[0], way[1])) * DEG], fov: s.fov, view: { size: [WIDE, 1080], ...s.view },
    };
  },
  things(view) { const s = streetOf(view); return quiet(() => (lay as unknown as (s: Street, wide: number) => { scene: Scene })(s, WIDE)).scene; },
};
