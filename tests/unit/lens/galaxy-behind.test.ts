import { expect, it } from 'vitest';
import { galaxyBehind } from '../../../src/engine/light/lens/galaxy-behind';

it('asks for the directions of the bent rays, and is read anew when a tile has come', () => {
  const asked: unknown[][] = [], stats = { frames: 0, tiles: 3, rays: 0, fromStore: 0 }, sky = { stats, reader: () => [], ask: (...a: unknown[]) => { asked.push(a); } } as unknown as Parameters<typeof galaxyBehind>[0], r = galaxyBehind(sky, 'x');
  r.ask('hole', [[0, 0, 1]], 1e-3); expect(asked).toEqual([['hole', [[0, 0, 1]], 1e-3]]); const was = r.stamp(); stats.tiles++; expect(r.stamp()).not.toBe(was);
});
