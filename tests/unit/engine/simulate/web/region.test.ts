import { expect, it, vi } from 'vitest';
import { webRegion, webTile, webTileJobs } from '../../../../../src/engine/simulate/web/work';
import { tilesRound } from '../../../../../src/session/web/reach';
import * as field from '../../../../../src/universe/address/field';

vi.mock('../../../../../src/universe/address/field', async original => {
  const real = await original<typeof field>();
  return { ...real, region: vi.fn(real.region) };
});

it('makes the fields of the tiles about two places once, however the tiles alternate', () => {
  const wanted = tilesRound([[136, 219, 110], [150, 260, 140]], [0, 0, 0, 0, 0, 1, 1]);
  expect(wanted.length).toBeGreaterThan(80);
  for (const { level, cell } of wanted) webTile({ seed: 1, level, cell });
  expect(vi.mocked(field.region).mock.calls.length).toBeLessThan(30);
});

it('sends the tiles under one cell of level 8 to one hand, and prefers that hand for those that share the coarsest field', () => {
  const ask = (level: number, x: number, y: number, z: number) => ({ seed: 1, level, cell: [x, y, z] as [number, number, number] }), { alone } = webTileJobs.jobs.tile;
  const inside = [ask(8, 1, 1, 1), ask(9, 2, 3, 2), ask(10, 5, 6, 4), ask(11, 11, 15, 8), ask(12, 16, 31, 23)], beside = ask(8, 2, 1, 1);
  expect(new Set(inside.map(alone)).size).toBe(1);
  expect(alone(beside)).not.toBe(alone(inside[0]!));
  expect(new Set([...inside, beside, ask(6, 0, 0, 0)].map(webRegion)).size).toBe(1);
  expect(webRegion(ask(6, 1, 0, 0))).not.toBe(webRegion(beside));
});
