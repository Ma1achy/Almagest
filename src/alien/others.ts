/**
 * Places of other life (cloud/other-life): bodies of silicone, sulphur, plated metal, wax, salt glass, and a moor that is one animal, by their own maker (old/other-life/scenes.ts). An eighth place of his, a living
 * rope in the air ninety kilometres up, has no ground to stand on and is not here.
 */
import type { World } from './old/other-life/matter.ts';
import { SCENES } from './old/other-life/scenes.ts';
import { SITES } from './old/other-life/places.ts';
import { Mesh } from './old/other-life/bodies.ts';
import { UNIT } from './old/living-ground/kit.ts';

export const OTHERS = ['slag', 'brim', 'clang', 'tallow', 'pan', 'moor', 'press'] as const;
export type OtherId = typeof OTHERS[number];
export const isOther = (id: string): id is OtherId => (OTHERS as readonly string[]).includes(id);
/** Star of each: K, and light over that at one metre from its face, as sky.ts has them (`B`); shares of its gas and haze straight up, and what dims fastest. */
const SKIES: Record<OtherId, { star: [number, number]; site: string; haze: number; falls: number }> = {
  slag: { star: [4300, 1.9e-4], site: 'slag', haze: 0.30, falls: 0.9 }, brim: { star: [5600, 5.5e-5], site: 'brim', haze: 0.05, falls: 1.2 }, clang: { star: [5000, 6e-5], site: 'clang', haze: 0.22, falls: 0.5 }, tallow: { star: [5772, 7.4e-7], site: 'tallow', haze: 2.2, falls: 1.6 },
  pan: { star: [5400, 5.0e-5], site: 'pan', haze: 0.08, falls: 1 }, moor: { star: [4300, 1.9e-4], site: 'slag', haze: 0.18, falls: 0.9 }, press: { star: [4800, 4e-5], site: 'press', haze: 0.5, falls: 0.3 },
};
export const otherSky = (id: OtherId) => ({ ...SKIES[id], at: SITES[SKIES[id].site]! });
/** Which of its sheets are a liquid that the engine's water can be; lava is not. */
const WET: Partial<Record<OtherId, true>> = { clang: true, tallow: true, pan: true };
export const otherLevel = (id: OtherId, w: World): number | null => WET[id] && w.lays[1] ? w.lays[1].h(0, 0) : null;
/** One of its three pictures: `wide`, `stand`, `close`. */
export function otherView(id: OtherId, cam = 'stand'): { scene: World; view: Record<string, unknown> } {
  const { w, view, film } = SCENES[id]!({ at: cam });
  // The lake of lava is a thing: a sheet as hot as its maker says, 600 K at its plates, that cracks open brighter.
  const hot = id === 'slag' ? w.lays[1] : undefined;
  if (hot) {
    const M = new Mesh(), n = 120, side = 420, at = (i: number, j: number): [number, number] => [-20 + side * i / n, side * (j / n - 0.5)];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const [x, y] = at(i, j); M.vert([x, y, hot.h(x, y)], [0, 0, 1], 600, 1); }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, m = hot.mat(...at(i, j), 0); M.tri(a, a + 1, a + n + 2, m); M.tri(a, a + n + 2, a + n + 1, m); }
    w.put(w.single(M), UNIT);
  }
  return { scene: w, view: { ...view, develop: film } };
}
