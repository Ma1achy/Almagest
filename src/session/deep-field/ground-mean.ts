import { CELLS, nodeAt } from '../../core/math/geometry/cube';
import { failed, succeeded } from '../../core/result';
import { NONE } from '../../core/physics/matter/types';
import { SUBSTANCES } from '../../core/physics/matter/substances';
import { groundRows } from '../../engine/render/matter/surface/ground-rows';
import { samplePatchSteps, type Patch } from '../../kinds/land/planet/land/ground/patch';
import { FACES, root } from '../../kinds/land/planet/land/page/first';
import { placeOf } from '../../kinds/land/planet/land/placement';
import { atOnce } from '../../makers/cosmos/galaxy/slices';
import { world, type Land } from '../../makers/land/planet-sites/land/ground/relief';
import type { GroundMean } from '../../makers/land/planet-sites/living/gives';
import type { Answer } from '../../universe/address/faces';

// source: seed 1 star 11/0/0/0/39, 486 places stand within 2.5 % of 6,534 in the sea and in every share of six worlds, 150 told a sea of .54 for .62
const SIDE = 8;

export function meanOfPages(land: Land, pages: readonly Pick<Patch, 'heightM' | 'names' | 'shares' | 'waterDepthM'>[]): Answer<GroundMean> {
  const substances = new Map<string, number>(), side = Math.sqrt(pages[0]!.heightM.length) - 1;
  let all = 0, height = 0, sea = 0, dry = 0;
  for (const { heightM, names, shares, waterDepthM } of pages) {
    const rows = groundRows(names, placeOf({ land })), missing = names.find((name, k) => !rows[k] && name !== 'shade');
    if (missing) return failed({ kind: 'part-not-in-yet', what: 'ground recipe for ' + missing });
    for (let y = 0, n = 0; y <= side; y++) for (let x = 0; x <= side; x++, n++) {
      const u = nodeAt(0, x * CELLS / side), v = nodeAt(0, y * CELLS / side), rim = (at: number) => at % side ? 1 : .5;
      // source: geometry, a cell of a cube's face seen from its middle
      const area = rim(x) * rim(y) * (1 + u * u + v * v) ** -1.5, depthM = waterDepthM?.[n] ?? 0;
      all += area;
      height += area * (heightM[n]! + depthM);
      if (depthM > 0) { sea += area; continue; }
      // source: cover.wgsl frameSkin, what has no recipe is left out and the rest stands for all
      const row = names.map((_, k) => rows[k] ? shares[n * names.length + k]! : 0), whole = row.reduce((a, b) => a + b, 0);
      if (!(whole > 0)) continue;
      dry += area;
      row.forEach((share, k) => {
        const recipe = rows[k];
        if (!recipe || !share) return;
        const filled = recipe.sub.reduce((sum, id, i) => id === NONE ? sum : sum + recipe.share[i]!, 0);
        recipe.sub.forEach((id, i) => { if (id !== NONE && recipe.share[i]! > 0) { const name = SUBSTANCES[id]!.id; substances.set(name, (substances.get(name) ?? 0) + area * share / whole * recipe.share[i]! / filled); } });
      });
    }
  }
  return succeeded({ heightM: height / all, seaShare: sea / all, substances: [...substances].map(([id, share]) => ({ id, share: share / dry })) });
}

// source: OURS, a world of ice takes some 220 ms, so the hand can be taken back after each row of a page
export function* meanSteps(land: Land, radiusM: number, map?: Parameters<typeof world>[2], side = SIDE): Generator<void, Answer<GroundMean>> {
  const made = world(land, radiusM, map), pages: Patch[] = [];
  for (const face of FACES) { yield; pages.push(yield* samplePatchSteps(made, root(face), side)); }
  return meanOfPages(land, pages);
}
export const meanOf = (...asked: Parameters<typeof meanSteps>): Answer<GroundMean> => atOnce(meanSteps(...asked));
