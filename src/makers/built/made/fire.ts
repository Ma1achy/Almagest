import type { Fume } from '../../shared/records/air/fume';
import type { Lamp } from '../../../core/physics/light/emission/lamp';
import type { Vector3 } from '../../../core/physics/matter/types';
import { radiance } from '../../../core/physics/light/planck';
import { rec709Luma } from '../../../core/physics/light/srgb.twin';
import { fumesOf, lampsOf, type Line } from './core';

export function firesIn(line: Line): Fume[] {
  return fumesOf(line).map(words => {
    const f = new Float32Array(words.buffer, words.byteOffset + 4, words.length - 1);
    const n = new Uint32Array(f.buffer, f.byteOffset, f.length);
    const on = (s: number): Vector3 => [f[0]! + f[3]! * s, f[1]! + f[4]! * s, f[2]! + f[5]! * s];
    if (words[0] === 4) return { words, mid: on(f[22]! / 2), reachM: Math.hypot(f[22]! / 2, f[26]!) };
    if (words[0] === 5) {
      const h0 = (n[3]! - 1) * f[6]! / 2, h1 = (n[4]! - 1) * f[6]! / 2, h2 = (n[5]! - 1) * f[6]! / 2;
      return { words, mid: [f[0]! + h0, f[1]! + h1, f[2]! + h2], reachM: Math.hypot(h0, h1, h2) };
    }
    if (words[0] === 6) return { words, mid: on(-0.45 * f[16]!), reachM: 0.62 * f[16]! };
    return { words, mid: on(f[7]! / 2), reachM: Math.hypot(f[7]! / 2 + f[6]!, 4 * (f[6]! + 0.1 * f[7]!)) };
  });
}
const COLOURS = [0.61, 0.55, 0.465] as const;
const warm = new Map<number, Vector3>();
function colourOf(kelvin: number): Vector3 {
  let c = warm.get(kelvin);
  if (!c) {
    const l0 = radiance(kelvin, COLOURS[0]) / radiance(5772, COLOURS[0]);
    const l1 = radiance(kelvin, COLOURS[1]) / radiance(5772, COLOURS[1]);
    const l2 = radiance(kelvin, COLOURS[2]) / radiance(5772, COLOURS[2]);
    const all = rec709Luma([l0, l1, l2]);
    warm.set(kelvin, c = [l0 / all, l1 / all, l2 / all]);
  }
  return c;
}
export const lampsIn = (line: Line): Lamp[] => lampsOf(line).map(l => {
  const c = colourOf(l.kelvin), k = l.klm / (4 * Math.PI) * 19.6 / 133;
  return { p: l.at, r: Math.max(l.radiusM, 0.01), i: [c[0] * k, c[1] * k, c[2] * k] };
});
