import { expect, it, vi } from 'vitest';
import { webRegion, webTile } from '../../../../../src/engine/simulate/web/work';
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
}, 300000);

it('gives every tile of one field the same region, and others another', () => {
  const inside = [[9, 2, 3, 2], [10, 5, 6, 4], [11, 11, 15, 8], [12, 16, 31, 23]].map(([level, x, y, z]) => webRegion({ level: level!, cell: [x!, y!, z!] }));
  expect(new Set(inside).size).toBe(1);
  expect(webRegion({ level: 9, cell: [3, 3, 2] })).not.toBe(inside[0]);
});
