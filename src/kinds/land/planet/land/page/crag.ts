import { siteGrid } from '../../../../../makers/land/planet-sites/made/site-grid';
import { CELLS } from '../../../../../core/math/geometry/cube';
import { unit } from '../../../../../core/math/vec';
import { siteOf } from '../../../../../makers/land/planet-sites/site-place';
import { cragPlace, isCrag } from '../../../../../makers/land/terrain/crags/place';
import type { TileAt } from '../../../../../universe/address/place-key';
import type { Patch } from '../ground/patch';

export function cragSite(made: unknown) {
  const design = siteOf(made);
  return design && isCrag(design.site) ? design.site : undefined;
}

export function cragPatch(site: string, radiusM: number, { face, level, i, j }: TileAt, side: number): Patch {
  const ground = cragPlace(site);
  const { h: heightM, flat, cellM } = siteGrid({ flat: ground.flat, height: ground.topM }, radiusM, face, level,
    i * CELLS, j * CELLS, side + 1, side + 1, CELLS / side);
  const count = heightM.length, waters = new Float32Array(count);
  const names = [ground.rock, 'gravel', 'snow', 'soil', 'leaves'], shares = new Float32Array(count * names.length);
  let lowM = Infinity, highM = -Infinity, missing: string | undefined;
  for (let y = 0, n = 0; y <= side; y++) for (let x = 0; x <= side; x++, n++) {
    const [a, b, here] = flat(x, y), z = heightM[n]!;
    lowM = Math.min(lowM, z);
    highM = Math.max(highM, z);
    const at = names.length * n;
    shares[at] = 1;
    if (!here) continue;
    const layers = ground.strata(a, b, z, () => {
      const dx = ground.topM(a + cellM, b, cellM) - ground.topM(a - cellM, b, cellM);
      const dy = ground.topM(a, b + cellM, cellM) - ground.topM(a, b - cellM, cellM);
      return unit([-dx, -dy, 2 * cellM]);
    }, cellM);
    if (!layers.ok) {
      missing = layers.error.what;
      continue;
    }
    const { loose, snow, soil, leaves } = layers.value;
    shares.set([Math.max(0, 1 - loose - snow - soil - leaves), loose, snow, soil, leaves], at);
  }
  return { painted: true, heightM, lowM, highM, names, shares, waters, missing };
}
