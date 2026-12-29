/** What burns, smokes and shines in a maker's scene, for the engine: its fires with a ball round each, its lamps as lights of three colours. */
import type { Fume } from '../engine/surface/fume';
import type { Lamp } from '../engine/surface/lamps';
import type { V3 } from '../engine/matter/types';
import { radiance } from '../photometric/body/planck';
import { fumesOf, lampsOf, type Line } from './core';

export function firesIn(line: Line): Fume[] {
  return fumesOf(line).map(words => {
    const f = new Float32Array(words.buffer, words.byteOffset + 4, words.length - 1), n = new Uint32Array(f.buffer, f.byteOffset, f.length), on = (s: number): V3 => [0, 1, 2].map(k => f[k]! + f[3 + k]! * s) as unknown as V3;
    if (words[0] === 4) return { words, mid: on(f[22]! / 2), reachM: Math.hypot(f[22]! / 2, f[26]!) };
    if (words[0] === 5) { const half = [3, 4, 5].map(k => (n[k]! - 1) * f[6]! / 2); return { words, mid: half.map((h, k) => f[k]! + h) as unknown as V3, reachM: Math.hypot(...half) }; }
    if (words[0] === 6) return { words, mid: on(-0.45 * f[16]!), reachM: 0.62 * f[16]! };
    return { words, mid: on(f[7]! / 2), reachM: Math.hypot(f[7]! / 2 + f[6]!, 4 * (f[6]! + 0.1 * f[7]!)) };
  });
}
const COLOURS = [0.61, 0.55, 0.465] as const, SHARE = [0.2126, 0.7152, 0.0722] as const, warm = new Map<number, V3>();
/** Light of a warmth as three colours, beside sunlight, for one unit of brightness. */
function colourOf(kelvin: number): V3 { let c = warm.get(kelvin); if (!c) { const l = COLOURS.map(um => radiance(kelvin, um) / radiance(5772, um)), all = l.reduce((a, x, k) => a + SHARE[k]! * x, 0); warm.set(kelvin, c = l.map(x => x / all) as unknown as V3); } return c; }
/** Sunlight was 133 klx for these makers, and is 19.6 on the scale of the lamps (engine/surface/lamps.ts). A lamp with a beam gives its light all round: their list knows no beams yet. They throw shadows: the few strongest near the eye have a view of their own, and walls send their light on. */
export const lampsIn = (line: Line): Lamp[] => lampsOf(line).map(l => ({ p: l.at, r: Math.max(l.radiusM, 0.01), i: colourOf(l.kelvin).map(c => c * l.klm / (4 * Math.PI) * 19.6 / 133) as unknown as V3, casts: true }));
