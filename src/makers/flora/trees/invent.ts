/** Trees of worlds that are not known, from their climate and star by the old rule (makers/flora/old/invent.ts), with a giant where there is one. */
import { smooth } from '../kit';
import type { Species } from '../old/grow';
import { from } from '../old/flora';
import { type World, invent } from '../old/invent';
import { SPECIES } from '../old/species';
/** The kinds of one world, `n` and, where there is water enough and little to pull it down, one giant (makers/alien/old/alien-lands/isle.ts `flora`). */
export function people(tag: string, w: World, n: number, seed: number): Record<string, Species> {
  const out: Record<string, Species> = {}, g = w.g ?? 1, H = Math.min(150, 95 * g ** -0.5 * smooth(0.3, 0.85, w.wet)), k = `${tag}-giant`;
  for (let i = 0; i < n; i++) out[`${tag}-${i + 1}`] = invent(`${tag}-${i + 1}`, w, seed * 100 + i);
  if (H > 45) { const t = out[`${tag}-1`]!; out[k] = from(SPECIES.kapok!, k, '', { H, D: H * 0.062, R: H * 0.36, base: 0.52, limbs: 13, angle: [1.3, 0.55], reach: 0.78, lead: 0.12, crook: 0.42, clumps: 95, clump: 0.16, marks: 11000, planks: 2.1, roots: 9, flare: 1.35, folds: 0.10, sag: 0.25, lai: 5, tip: 0.012, leaf: { shape: 'ovate', L: 0.34, W: 0.15, fold: 0.22, curl: 0.5, stalk: 0.25, wave: 0.08, lobes: 0 }, shoot: { ...SPECIES.kapok!.shoot, len: 0.7, r: 0.007, side: 3, set: 'spiral', gap: 0.07, hang: 0.25, level: 0.6 }, pigment: t.pigment, gloss: 0.3, bark: { kind: 'fibre', cell: 2.2, depth: 0.10, top: [0.185, 0.155, 0.125], low: [0.06, 0.048, 0.038], odd: [0.235, 0.215, 0.18], moss: 0.5, lichen: 0.45 }, niche: { T: w.T, dT: 5, wet: w.wet, dw: 0.2, shade: 0.4 } }); }
  return out;
}
/** The woods of floating land: `holm` of makers/alien/old/alien-lands/world.ts. */
export const HOLM_TREES = people('holm', { T: 21, swing: 5, wet: 0.88, wind: 0.12, g: 6.4 / 9.81, air: 1.7, star: 5500, browse: 0.4 }, 6, 404 & 63);
