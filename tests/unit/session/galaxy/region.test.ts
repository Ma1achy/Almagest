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
    // source: seed 1 at tick zero, stellar census with the young stars of 1cae19c1d, in the arithmetic of e62d8564f: a part in 10^12 from before.
    expect(read(2147483650)).toStrictEqual({
      unitPc: 9142.227597343579,
      star: {
        seed: 8521093470972447, in: [1, 9, 0, 0, 2147483650],
        at: [0.4763296927646308, 1.5359771517220933, -0.0003617438051168463],
        atPc: [4354.714462626996, 14042.252705362907, -3.3071441983073098],
        massSun: 11.852152072663118, age: 0.015951420589735074, light: 696.758538055029, metals: -0.032326388578216125,
      },
    });
    expect(stars).not.toHaveBeenCalled();
    expect(read(3221226172).star.in[4]).toBe(3221226172);
    expect(stars.mock.calls.length).toBeGreaterThan(0);
    expect(stars.mock.calls.length).toBeLessThanOrEqual(256);
    expect(census).toHaveBeenCalledOnce();
    expect(census.mock.results[0]!.value.complexes).toHaveLength(1);
    expect(population).not.toHaveBeenCalled();
  } finally { vi.restoreAllMocks(); }
});
