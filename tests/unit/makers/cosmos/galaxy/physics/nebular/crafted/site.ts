import { sweptGas, type CraftSite } from '../../../../../../../../src/makers/cosmos/galaxy/physics/nebular/crafted/index';
import { buildFrontMap } from '../../../../../../../../src/makers/cosmos/galaxy/physics/nebular/regions/front';
import { readTile, stirTile } from '../../../../../../../../src/makers/cosmos/galaxy/physics/nebular/regions/stir';

const tile = stirTile(1.33);
export const read = (u: readonly number[]) => readTile(tile, u);
const gas = (d: readonly number[], r: number) => 300 * Math.exp(
  0.8 * [0, 1, 2].reduce((s, a) => s + Math.sin(r * d[a]! * (0.7 + 0.4 * a) + a) + 0.5 * Math.sin(2.3 * r * d[a]! + r * d[(a + 1) % 3]!), 0) - 0.6
);
export const map = buildFrontMap({ q: 5e49, ageMyr: 0.8, rMax: 30 }, gas, 48, 64);
export const site = (key: number): CraftSite => ({ seed: 1719, key, ageMyr: 0.8, meanR: map.meanR, front: () => map.meanR, swept: sweptGas(map) });
