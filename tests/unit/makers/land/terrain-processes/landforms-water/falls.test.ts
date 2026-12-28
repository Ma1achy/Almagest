import { expect, it } from 'vitest';
import { wallAt, wallsOf, WALL_POINT } from '../../../../../../src/makers/land/local-ground/core';
import { tilesOf } from '../../../../../../src/kinds/land/rock-wall/world';

it('stands before a wall of its own', () => {
  const [w] = wallsOf('falls plunge'), p = wallAt('falls plunge', 0, 0, 0, w!.long / 20, 1.75 * w!.top / 20, 21, 21, 0.2), x = Array.from({ length: 441 }, (_, i) => p[WALL_POINT * i]!), z = Array.from({ length: 441 }, (_, i) => p[WALL_POINT * i + 2]!);
  expect(p.every(Number.isFinite)).toBe(true); expect(Math.max(...z)).toBeGreaterThan(24); expect(Math.min(...z)).toBeLessThan(0); expect(Math.max(...x) - Math.min(...x)).toBeGreaterThan(3);
  const tiles = tilesOf('falls plunge'), carry = tiles.filter(t => t.drops); expect(carry).toHaveLength(1); expect(carry[0]!.drops).toHaveLength(1); expect(tilesOf('falls cascade').filter(t => t.drops)[0]!.drops).toHaveLength(9); console.log(tiles.length, 'tiles of', tiles[0]!.sideM.toFixed(1), 'm');
}, 120000);
