import { expect, it } from 'vitest';
import { NET_LEVELS, NET_TEXELS, shoreNetLevels } from '../../../../../src/makers/land/waters/shore/net';

it('covers just the share of foam that is left', () => {
  const [net] = shoreNetLevels();
  for (const share of [0.05, 0.2, 0.5, 0.8]) expect(net!.filter(x => x < 255 * share).length / net!.length).toBeCloseTo(share, 1);
});

it('joins at its borders as it does inside', () => {
  const [net] = shoreNetLevels(), side = NET_TEXELS, at = (x: number, y: number) => net![y * side + x]!;
  const jump = (x: number) => { let sum = 0; for (let i = 0; i < side; i++) sum += Math.abs(at(x, i) - at((x + side - 1) % side, i)) + Math.abs(at(i, x) - at(i, (x + side - 1) % side)); return sum / side; };
  const inside = [90, 170, 256, 333, 410].map(jump);
  expect(jump(0)).toBeLessThan(1.6 * Math.max(...inside));
});

it('comes down to its mean, level by level', () => {
  const levels = shoreNetLevels();
  expect(levels).toHaveLength(NET_LEVELS);
  expect(levels.at(-1)![0]! / 255).toBeCloseTo(0.5, 1);
});
