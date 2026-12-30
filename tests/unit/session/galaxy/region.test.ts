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
    address: '10/273/448/247/0>1/280/0/0/' + rank, seed: 1, moment: 0n, how: NONE,
  }));
  try {
    // source: seed 1 at tick zero, original full stellar census.
    expect(read(2147483693)).toStrictEqual({
      unitPc: 9142.227597343579,
      star: {
        seed: 2093204290564551, in: [1, 280, 0, 0, 2147483693],
        at: [-0.543218920168353, -0.9607924677645513, -0.00925300260107533],
        atPc: [-4966.231003362296, -8783.783414116922, -84.5930557378428],
        massSun: 117.47394026112484, age: 0.001123994956715233, light: 58192.130514043616, metals: 0.031694495129334754,
      },
    });
    expect(stars).not.toHaveBeenCalled();
    expect(read(3221306736).star.in[4]).toBe(3221306736);
    expect(stars.mock.calls.length).toBeGreaterThan(0);
    expect(stars.mock.calls.length).toBeLessThanOrEqual(256);
    expect(census).toHaveBeenCalledOnce();
    expect(census.mock.results[0]!.value.complexes).toHaveLength(1);
    expect(population).not.toHaveBeenCalled();
  } finally { vi.restoreAllMocks(); }
});
