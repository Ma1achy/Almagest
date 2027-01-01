import { expect, it } from 'vitest';
import { openGalaxyLaws } from '../../../../../../src/makers/cosmos/galaxy/laws/face';
import { brightSteps, nebulaeAt } from '../../../../../../src/makers/cosmos/galaxy/laws/nebulae';
import { USUAL_SPIRAL_RECORD } from '../../../../../../src/makers/cosmos/galaxy/laws/records';
import { atOnce } from '../../../../../../src/makers/cosmos/galaxy/slices';
import { valueOf } from '../../../../names/value';

it('names the brightest nebulae of a galaxy alone, each as the whole list has it', () => {
  const laws = openGalaxyLaws(USUAL_SPIRAL_RECORD), kinds = ['hii-region', 'planetary-nebula'] as const, whole = valueOf(nebulaeAt(laws, 0n, kinds));
  const gas = whole.reduce((sum, { kind, hAlphaErgPerS }) => sum + (kind === 'hii-region' ? hAlphaErgPerS! : 0), 0);
  let before = whole.length / 4;
  for (const share of [5e-5, 1e-3]) {
    const some = valueOf(nebulaeAt(laws, 0n, kinds, valueOf(atOnce(brightSteps(laws, 0n, share)))));
    expect(some).toEqual(whole.filter(({ kind, hAlphaErgPerS }) => kind === 'hii-region' && hAlphaErgPerS! >= share * gas));
    expect(some.length).toBeGreaterThan(20);
    expect(some.length).toBeLessThan(before);
    before = some.length;
  }
}, 120_000);
