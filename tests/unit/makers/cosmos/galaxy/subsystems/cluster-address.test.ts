import { momentFromDeltaGyr } from '../../../../../../src/universe/time/now';
import { clusterIndex } from '../../../../../../src/makers/cosmos/galaxy/subsystems/stars/starfield/tree/lookup';
import { expect, it } from 'vitest';
import { valueOf } from '../../../../names/value';
import galaxy from '../../../../../../src/makers/cosmos/galaxy/laws/plug';
import stars from '../../../../../../src/makers/cosmos/galaxy/subsystems/stars/plug';
import { totalOf } from '../../../../../../src/makers/cosmos/galaxy/subsystems/stars/starfield/tree/blocks';
import { facesFor } from '../../../../../../src/session/plug/faces';
import { placeParts } from '../../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../../src/universe/common';

const universe = { seed: 1, how: NONE };
const take = facesFor([galaxy, stars], universe)(stars);
for (const address of ['10/273/448/247/0', '10/203/436/210/0']) {
  it('groups glowing regions without counting their clusters twice in ' + address, async () => {
    const face = valueOf(await take('star-tree'));
    const tree = valueOf(await face.of({ address, moment: 0n })).branches!;
    const clusters = new Map(tree.clusters.map(group => [group.address, group]));
    const first = tree.clusters[0]!;
    expect(() => clusterIndex([first, first])).toThrow(/distinct/);
    expect(clusters.size).toBe(tree.clusters.length);
    const regions = valueOf(tree.regions());
    expect(regions.length).toBeGreaterThan(0);
    const groups = regions.flatMap(row => row.clusters);
    expect(new Set(groups).size).toBe(groups.length);
    expect(groups.length).toBe(tree.clusters.filter(group => group.kind === 'young-cluster').length);
    for (const row of regions) {
      expect(valueOf(placeParts(row.address)).galaxy).toBe(address);
      expect(valueOf(tree.star(row.source)).address).toBe(row.source);
      const children = row.clusters.map(key => clusters.get(key)!);
      expect(children.every(group => group.ageGyr >= 0 && group.radiusPc > 0 && placeParts(group.address).ok)).toBe(true);
      expect(totalOf(children)).toEqual(row.stars);
      expect(row.hAlphaErgPerS).toBeGreaterThan(0);
    }
    const sum = totalOf([...tree.cells, ...tree.clusters]);
    expect(sum.count).toBe(tree.count);
    expect(sum.massSun / tree.massSun).toBeCloseTo(1, 10);
    expect(sum.lightLsunR / tree.lightLsunR).toBeCloseTo(1, 10);
  }, 120000);
}

it('moves merger clusters and glowing regions by address and date while conserving sums', async () => {
  const face = valueOf(await take('star-tree'));
  const address = '10/203/436/210/0';
  const now = valueOf(await face.of({ address, moment: 0n })).branches!;
  const later = valueOf(await face.of({ address, moment: momentFromDeltaGyr(0.05) })).branches!;
  const firstNow = now.clusters[0]!;
  const firstLater = later.clusters.find(c => c.address === firstNow.address);
  expect(firstLater).toBeDefined();
  const moved = Math.hypot(
    firstLater!.atPc[0] - firstNow.atPc[0],
    firstLater!.atPc[1] - firstNow.atPc[1],
    firstLater!.atPc[2] - firstNow.atPc[2],
  );
  expect(moved).toBeGreaterThan(100);
  const regionsLater = valueOf(later.regions());
  expect(regionsLater.length).toBeGreaterThan(0);
  const sum = totalOf([...later.cells, ...later.clusters]);
  expect(sum.count).toBe(later.count);
  expect(sum.massSun / later.massSun).toBeCloseTo(1, 10);
  expect(sum.lightLsunR / later.lightLsunR).toBeCloseTo(1, 10);
}, 120000);
