import { expect, it } from 'vitest';
import { medium } from '../../../../engine/sound/ask';
import { clapsOf } from '../../../../../../src/makers/shared/sound/laws/thunder';

it('broadens with actual travel distance, independently of which channel bend produced a shock', () => {
  const air = medium('earth-air')!;
  const channel = { distanceM: 900, channelM: 1000, energyJPerM: 40000 };
  const claps = [1, 2].flatMap(seed => clapsOf(channel, air, seed)).sort((a, b) => a.delayS - b.delayS);
  const first = claps[0]!, last = claps.at(-1)!;
  expect(last.pushS).toBeGreaterThan(first.pushS);
  for (const clap of claps) {
    const fraction = (Math.sqrt(clap.delayS) - Math.sqrt(first.delayS)) / (Math.sqrt(last.delayS) - Math.sqrt(first.delayS));
    expect(clap.pushS ** 2).toBeCloseTo(first.pushS ** 2 + fraction * (last.pushS ** 2 - first.pushS ** 2), 14);
  }
});
