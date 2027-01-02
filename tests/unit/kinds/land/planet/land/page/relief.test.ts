import { expect, it, vi } from 'vitest';
import { CELLS, STORE } from '../../../../../../../src/core/math/geometry/cube';
import { sheet, world } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { makePage } from '../../../../../../../src/kinds/land/planet/land/page';

it('keeps the fine relief in the ground seen by feet as well as in the painted page', () => {
  const terrain = world({ seed: 4, gravity: 3.71, oldestGyr: 3.85, strewn: 'mars' }, 3.3895e6);
  const level = 20, i = 2 ** (level - 1);
  const page = makePage(terrain, 2, level, i, i);
  const ground = sheet(terrain, 2, level, i * CELLS, i * CELLS, 5, 5);
  for (const [k, h] of ground.h.entries()) {
    const index = (1 + Math.floor(k / 5)) * STORE + 1 + k % 5;
    expect(page.height[2 * index]).toBe(Math.fround(h - page.midM));
  }
});

it('packs every material law from one composed sheet', async () => {
  const pack = await import('../../../../../../../src/makers/land/planet-sites/land/pack');
  const heights = vi.spyOn(pack, 'packHeight');
  try {
    for (const made of ['moon', 'first-earth', undefined] as const) {
      const terrain = world({ seed: 72, gravity: 1.6, oldestGyr: 3.8, made }, 1737e3);
      terrain.changeM = () => 7;
      const page = makePage(terrain, 0, 2, 1, 1);
      expect(heights).toHaveBeenCalledTimes(1);
      const sample = sheet(terrain, 0, 2, 128, 128, 3, 3);
      expect(page.height[2 * (65 * STORE + 65)]).toBe(Math.fround(sample.h[0]! - page.midM));
      heights.mockClear();
    }
  } finally {
    heights.mockRestore();
  }
});

it('uses neighbouring ground to measure the slope even for a one-node contact request', async () => {
  const sites = await import('../../../../../../../src/makers/land/terrain/site');
  const slopes: number[] = [];
  const site = vi.spyOn(sites, 'recordedSite').mockReturnValue({
    flat: d => [d[1] * 1e6, d[2] * 1e6, true], height: x => x,
    paint: (_x, _y, _z, slope) => { slopes.push(slope); },
  });
  try {
    const terrain = world({ seed: 72, gravity: 1, oldestGyr: 1,
      made: { site: 'slope', gravity: 1, radiusM: 1e6 } }, 1e6);
    sheet(terrain, 0, 5, 1024, 1024, 1, 1);
    expect(slopes).toHaveLength(1);
    expect(slopes[0]).toBeCloseTo(1, 8);
  } finally {
    site.mockRestore();
  }
});
