import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { nextTurn } from '../../../../src/core/workers/turn';
import { starAtAddress } from '../../../../src/search/distance/addressed';
import * as decoded from '../../../../src/session/galaxy/star';
import * as leaves from '../../../../src/makers/cosmos/galaxy/subsystems/stars/starfield/tree/individuals';
import { NONE } from '../../../../src/universe/common';

// source: starAtAddress before the change at tick zero, SHA-256 of JSON address and answer pairs.
const samples = [
  {
    seed: 1, galaxy: '10/273/448/247/0', digest: 'd6d1fb96016f69d183664e7239b5a9519177274149f0b93ae107a39e22718633',
    cells: [
      ['14/-7/-21/-7', [16384, 16385, 16386]],
      ['1/280/0/0', [2147483693, 3221306736]],
      ['1/3/0/6', [2147483750, 3221243807]],
      ['1/3/0/0', [2147483878, 3221280416]],
      ['1/3/0/25', [2147483648, 3221230068]],
      ['1/3/0/72', [2147483655, 3221226807]],
      ['1/3/0/81', [2147483653, 3221226668]],
      ['1/3/0/43', [2147483653, 3221227554]],
      ['1/3/0/220', [2147483648, 3221225827]],
      ['1/3/0/273', [2147483651, 3221225736]],
      ['1/3/0/49', [2147483652, 3221227255]],
      ['1/-1/0/0', [3221225472]],
      ['1/-1/0/1', [3221225472]],
      ['1/-1/0/2', [3221225472]],
      ['1/-1/0/3', [3221225472]],
      ['9/0/1/1', [0, 2, 1502, 3, 4099, 5, 4101, 6, 7, 8, 4104, 10, 4106, 4107, 12, 4108, 15, 1515, 16, 4112, 1516, 17, 1517, 18, 19, 1519, 20, 1520, 5616, 21, 22, 23, 24, 1524, 5620, 25, 1525, 26, 27, 28, 29, 30, 31]],
    ],
  },
  {
    seed: 1, galaxy: '10/35/-9/-16/0', digest: '26d9edfde96b081c22d6bd2e8d84157b7c540932111d00f69b131845e60cd95c',
    cells: [
      ['12/-4/-6/-1', [16384, 16385, 16386, 16387, 16388, 16389, 16390, 16391, 16392, 16393, 16394, 16395, 16396, 16397, 16398]],
      ['1/54/0/1780', [2147483904, 3221339211]],
      ['1/54/0/3', [2147483705, 3221249308]],
      ['1/54/0/1', [2147483671, 3221259181]],
      ['1/54/0/35', [2147483660, 3221230010]],
      ['1/54/0/23', [2147483681, 3221232212]],
      ['1/54/0/171', [2147483653, 3221226121]],
      ['1/54/0/38', [2147483658, 3221229482]],
      ['1/54/0/562', [2147483648, 3221225560]],
      ['1/54/0/300', [2147483648, 3221225788]],
      ['1/54/0/81', [2147483653, 3221226990]],
      ['1/-1/0/0', [3221225472]],
      ['1/-1/0/1', [3221225472]],
      ['1/-1/0/2', [3221225472]],
      ['1/-1/0/3', [3221225472]],
      ['9/0/1/1', [0, 2, 4098, 1502, 5598, 3, 4, 4100, 1504, 5600, 5, 4101, 6, 7, 8, 10, 11, 1511, 12, 13, 4110, 15, 4111, 1515, 5611, 16, 1516, 17, 4113, 18, 4114]],
    ],
  },
  {
    seed: 11, galaxy: '10/263/248/270/0', digest: 'fbd86d21d01affd0d2edccafe0290400b3516300526e464b3b13c3ad8848b8a8',
    cells: [
      ['13/-2/-7/-6', [16384, 16385, 16386, 16387, 16388, 16389, 16390, 16391, 16392, 16393, 16394, 16395, 16396, 16397, 16398, 16399, 16400, 16401, 16402, 16403]],
      ['1/84/0/1', [2147483710, 3221267855]],
      ['1/84/0/75', [2147483652, 3221226330]],
      ['1/84/0/98', [2147483650, 3221226051]],
      ['1/84/0/9', [2147483649, 3221231299]],
      ['1/84/0/56', [2147483652, 3221226846]],
      ['1/84/0/281', [2147483650, 3221225688]],
      ['1/84/0/200', [2147483649, 3221225819]],
      ['1/84/0/171', [2147483649, 3221225884]],
      ['1/84/0/2', [2147483701, 3221245247]],
      ['1/84/0/146', [2147483648, 3221225875]],
      ['1/-1/0/0', [3221225472]],
      ['1/-1/0/1', [3221225472]],
      ['1/-1/0/2', [3221225472]],
      ['1/-1/0/3', [3221225472]],
      ['9/0/1/1', [0, 1500, 1, 2, 4098, 1502, 3, 4, 5, 7, 4103, 8, 9, 10, 12, 13, 14, 4110, 15, 1515, 16, 17, 1517, 5613, 19, 20]],
    ],
  },
] as const;

it('preserves 210 addressed stars and decodes only the requested field block and faint leaf', { timeout: 240000 }, async () => {
  const stars = vi.spyOn(decoded, 'starOf');
  const faint = vi.spyOn(leaves, 'individuals');
  try {
    for (const { seed, galaxy, cells, digest } of samples) {
      const addresses = cells.flatMap(([cell, ranks]) => ranks.map(rank => galaxy + '>' + cell + '/' + rank));
      expect(new Set(addresses).size).toBe(70);
      const pairs = addresses.map(address => [address, starAtAddress({ address, seed, how: NONE, moment: 0n })]);
      expect(createHash('sha256').update(JSON.stringify(pairs)).digest('hex')).toBe(digest);
      expect(faint).toHaveBeenCalledOnce();
      expect(faint.mock.results[0]!.value.length).toBeGreaterThan(0);
      // source: starfield/cells.ts emits at most 76 primaries and their companions per cell.
      expect(stars.mock.calls.length).toBeLessThanOrEqual(152);
      stars.mockClear();
      faint.mockClear();
      await nextTurn();
    }
  } finally { vi.restoreAllMocks(); }
});
