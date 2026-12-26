/**
 * Substances of other life (makers/alien/old/other-life/matter.ts) as materials of laid scenes: laws of wavelength asked at the three colours of the picture. The old tracer followed light into clear bodies;
 * here what comes back out of one is told beforehand by its loss and scatter, and its smooth front mirrors as it did.
 */
import type { Material } from './old/living-ground/kit.ts';
import type { Law, Stuff } from './old/other-life/matter.ts';

type V3 = [number, number, number];
const UM = [0.61, 0.55, 0.465] as const;
export const at = (l: Law | undefined, d: number): V3 => UM.map(u => l === undefined ? d : typeof l === 'number' ? l : l(u)) as V3;
/** Light that comes back out of a deep body which loses `lose` and turns round `scat` a metre, forward by `g` (Kubelka and Munk, with the scatter that turns it back), behind a border of index `n`. */
export function deepShare(lose: number, scat: number, g: number, n: number): number {
  const s = 0.75 * scat * (1 - g); if (s <= 0) return 0;
  const a = 1 + 2 * lose / Math.max(s, 1e-9), r = a - Math.sqrt(a * a - 1), out = ((n - 1) / (n + 1)) ** 2, back = 1 - (1 - out) / (n * n);
  // What reaches the border from inside is mostly turned round again.
  return Math.min(0.95, (1 - out) * (1 - back) * r / (1 - back * r));
}
/** Kinds 10 to 14 of makers/craft/laid/stuff.wgsl: dull, clear, metal, cloud, film. The words of a material are read there by these names. */
export function stuffMaterial(s: Stuff): Material {
  const refl = at(s.refl, 0.3), refl2 = at(s.refl2 ?? s.refl, 0.3), rough = s.rough ?? 0.5, lines = { nv: s.patch ?? 0.1, moss: s.sharp ?? 1, spot: s.grain ?? 0.01, lichen: s.crust ?? 0, bump: s.bump ?? 0 };
  switch (s.skin) {
    case 1: { const n = s.ior ?? 1.5, lose = at(s.lose, 0), scat = at(s.scat, 0); return { kind: 11, refl: lose.map((l, i) => deepShare(l, scat[i]!, s.g ?? 0, n)) as V3, tran: refl2, rough, f0: ((n - 1) / (n + 1)) ** 2, ...lines, vein: s.lines ?? 1, tex: s.flow ?? 0 }; }
    case 2: return { kind: 12, refl: at(s.n, 2.9), tran: at(s.k, 3), rough, f0: s.filmN ?? 2.3, ...lines, emit: at(s.filmK, 0) };
    case 3: { const lose = at(s.lose, 0), scat = at(s.scat, 0); return { kind: 13, refl: scat, tran: lose, rough: 1, f0: 0, ...lines, vein: s.lines ?? 1, tex: s.flow ?? 0, emit: at(s.line, 0) }; }
    case 4: return { kind: 14, refl: at(s.tran, 1), tran: [0, 0, 0], rough, f0: s.ior ?? 1.5, ...lines };
    default: return { kind: 10, refl, tran: refl2, rough, f0: 0.035, ...lines, vein: s.plate ?? 0, tex: s.inside ?? 0, emit: at(s.tran, 0) };
  }
}
