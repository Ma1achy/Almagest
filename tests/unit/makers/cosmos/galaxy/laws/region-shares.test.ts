import { expect, it } from 'vitest';
import { openGalaxyLaws } from '../../../../../../src/makers/cosmos/galaxy/laws/face';
import { joinRegions, regionShareSteps, type RegionShare } from '../../../../../../src/makers/cosmos/galaxy/laws/nebulae';
import { joinedShares, packedShare, shareOf } from '../../../../../../src/makers/cosmos/galaxy/laws/region-shares';
import { usualSpiralRecord } from '../../../../../../src/makers/cosmos/galaxy/laws/records';
import { atOnce } from '../../../../../../src/makers/cosmos/galaxy/slices';
import { valueOf } from '../../../../names/value';

it('carries the young regions of a galaxy between hands as rows of numbers, each the same as it was made', () => {
  const laws = openGalaxyLaws(usualSpiralRecord()), shares = [0, 1].map(part => valueOf(atOnce(regionShareSteps(laws, 0n, { part, of: 2 }))) as RegionShare);
  const packed = shares.map(packedShare);
  expect(shares[0]!.regions.length).toBeGreaterThan(1000);
  for (const [i, share] of shares.entries()) expect(shareOf(packed[i]!)).toEqual(share);
  expect(joinedShares(packed.map(share => [share]))[0]).toEqual(joinRegions(shares));
  expect(joinedShares([[null], [null]])).toEqual([null]);
  const own = (made: unknown) => { const fromMs = performance.now(); structuredClone(made); return performance.now() - fromMs; };
  console.log('records', shares[0]!.complexes.length, shares[0]!.regions.length, 'copied in', own(shares).toFixed(0), 'ms, as rows', own(packed).toFixed(0), 'ms');
}, 120_000);
