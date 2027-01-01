import { expect, it, vi } from 'vitest';
import * as procedural from '../../../../src/makers/cosmos/galaxy/presets/procedural';
import * as clouds from '../../../../src/makers/cosmos/galaxy/physics/nebular/census';
import * as clusters from '../../../../src/makers/cosmos/galaxy/laws/structure/structures';
import { starAtAddress } from '../../../../src/search/distance/addressed';
import { NONE } from '../../../../src/universe/common';
import { valueOf } from '../../names/value';

it('reads a region source and a sibling from one complex without making the galaxy draw', async () => {
  const population = vi.spyOn(procedural, 'makeGalaxyPopulation');
  const census = vi.spyOn(clouds, 'drawCensus');
  const stars = vi.spyOn(clusters, 'memberStar');
  const read = (rank: number) => valueOf(starAtAddress({
    address: '10/273/448/247/0>1/9/0/0/' + rank, seed: 1, moment: 0n, how: NONE,
  }));
  try {
    // source: seed 1 at tick zero, stellar census of the measured gas.
    expect(read(2147483650)).toStrictEqual({
      unitPc: 9142.227597343579,
      star: {
        seed: 8521093470972447, in: [1, 9, 0, 0, 2147483650],
        at: [-0.06279803079595364, 1.6215265344354057, -0.024963528760764762],
        atPc: [-574.1138902015994, 14824.36463294026, -228.22226156374379],
        massSun: 11.852152072663118, age: 0.015813369245194622, light: 704.8476519206943, metals: -0.032048998960307884,
      },
    });
    expect(stars).not.toHaveBeenCalled();
    expect(read(3221226472).star.in[4]).toBe(3221226472);
    expect(stars.mock.calls.length).toBeGreaterThan(0);
    expect(stars.mock.calls.length).toBeLessThanOrEqual(256);
    expect(census).toHaveBeenCalledOnce();
    expect(census.mock.results[0]!.value.complexes).toHaveLength(1);
    expect(population).not.toHaveBeenCalled();
  } finally { vi.restoreAllMocks(); }
});
