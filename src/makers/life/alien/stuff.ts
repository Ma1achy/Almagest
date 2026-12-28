import { normalShare } from '../../../core/physics/light/front.twin';
import { unhandled } from '../../../core/result';
import type { Material } from './living-ground/kit.ts';
import type { Law, Stuff } from './biochemistry/matter.ts';

type V3 = [number, number, number];
const UM = [0.61, 0.55, 0.465] as const;
export const spectrumAt = (l: Law | undefined, d: number): V3 => UM.map(u => l === undefined ? d : typeof l === 'number' ? l : l(u)) as V3;
// source: Kubelka-Munk with internal Fresnel reflection
export function deepShare(lose: number, scat: number, g: number, n: number): number {
  const s = 0.75 * scat * (1 - g); if (s <= 0) return 0;
  const a = 1 + 2 * lose / Math.max(s, 1e-9), r = a - Math.sqrt(a * a - 1), out = normalShare(n), back = 1 - (1 - out) / (n * n);
  return Math.min(0.95, (1 - out) * (1 - back) * r / (1 - back * r));
}
export function stuffMaterial(s: Stuff): Material {
  const refl = spectrumAt(s.refl, 0.3), refl2 = spectrumAt(s.refl2 ?? s.refl, 0.3), rough = s.rough ?? 0.5, lines = { nv: s.patch ?? 0.1, moss: s.sharp ?? 1, spot: s.grain ?? 0.01, lichen: s.crust ?? 0, bump: s.bump ?? 0 };
  switch (s.skin) {
    case 1: { const n = s.ior ?? 1.5, lose = spectrumAt(s.lose, 0), scat = spectrumAt(s.scat, 0); return { kind: 11, refl: lose.map((l, i) => deepShare(l, scat[i]!, s.g ?? 0, n)) as V3, tran: refl2, rough, f0: normalShare(n), ...lines, vein: s.lines ?? 1, tex: s.flow ?? 0 }; }
    case 2: return { kind: 12, refl: spectrumAt(s.n, 2.9), tran: spectrumAt(s.k, 3), rough, f0: s.filmN ?? 2.3, ...lines, emit: spectrumAt(s.filmK, 0) };
    case 3: { const lose = spectrumAt(s.lose, 0), scat = spectrumAt(s.scat, 0); return { kind: 13, refl: scat, tran: lose, rough: 1, f0: 0, ...lines, vein: s.lines ?? 1, tex: s.flow ?? 0, emit: spectrumAt(s.line, 0) }; }
    case 4: return { kind: 14, refl: spectrumAt(s.tran, 1), tran: [0, 0, 0], rough, f0: s.ior ?? 1.5, ...lines };
    case 0: return { kind: 10, refl, tran: refl2, rough, f0: 0.035, ...lines, vein: s.plate ?? 0, tex: s.inside ?? 0, emit: spectrumAt(s.tran, 0) }; default: return unhandled(s.skin);
  }
}
