import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { nextTurn } from '../../../../src/core/workers/turn';
import { starAtAddress } from '../../../../src/search/distance/addressed';
import * as decoded from '../../../../src/session/galaxy/star';
import * as leaves from '../../../../src/makers/cosmos/galaxy/subsystems/stars/starfield/tree/individuals';
import { NONE } from '../../../../src/universe/common';

// source: starAtAddress at tick zero with the measured gas of 31 December 2026, SHA-256 of JSON address and answer pairs.
const samples = [
  {
    seed: 1, galaxy: '10/273/448/247/0', digest: '63ace789d8bdfd5c93fe083cd53a633afd962f8be07166003ac8502039ff6dfc',
    cells: [
      ['14/-7/-21/-7', [16384, 16385, 16386]],
      ['1/0/0/0', [2147483673, 3221226472]],
      ['1/3/0/0', [2147483658, 3221226472]],
      ['1/3/0/1', [2147483653, 3221226472]],
      ['1/3/0/3', [2147483661, 3221226472]],
      ['1/7/0/0', [2147483657, 3221226472]],
      ['1/7/0/1', [2147483649, 3221226472]],
      ['1/7/0/3', [2147483657, 3221226472]],
      ['1/9/0/0', [2147483650, 3221226472]],
      ['1/9/0/1', [2147483648, 3221225572]],
      ['1/9/0/3', [2147483648, 3221225572]],
      ['1/-1/0/0', [3221225472]],
      ['1/-1/0/1', [3221225472]],
      ['1/-1/0/2', [3221225472]],
      ['1/-1/0/3', [3221225472]],
      ['9/0/1/1', [0, 2, 1502, 3, 4099, 5, 4101, 6, 7, 8, 4104, 10, 4106, 4107, 12, 4108, 15, 1515, 16, 4112, 1516, 17, 1517, 18, 19, 1519, 20, 1520, 5616, 21, 22, 23, 24, 1524, 5620, 25, 1525, 26, 27, 28, 29, 30, 31]],
    ],
  },
  {
    seed: 1, galaxy: '10/35/-9/-16/0', digest: 'f3c88659d1b595103294cae32f099efd3551c838aace8f4f0e468d8154efdb21',
    cells: [
      ['12/-4/-6/-1', [16384, 16385, 16386, 16387, 16388, 16389, 16390, 16391, 16392, 16393, 16394, 16395, 16396, 16397, 16398]],
      ['1/9/0/3', [2147483654, 3221226472]],
      ['1/11/0/0', [2147483658, 3221226472]],
      ['1/11/0/1', [2147483651, 3221226472]],
      ['1/11/0/3', [2147483649, 3221226472]],
      ['1/15/0/3', [2147483680, 3221226472]],
      ['1/24/0/0', [2147483659, 3221226472]],
      ['1/24/0/3', [2147483667, 3221226472]],
      ['1/25/0/0', [2147483648, 3221225572]],
      ['1/25/0/1', [2147483650, 3221225572]],
      ['1/25/0/3', [2147483648, 3221225572]],
      ['1/-1/0/0', [3221225472]],
      ['1/-1/0/1', [3221225472]],
      ['1/-1/0/2', [3221225472]],
      ['1/-1/0/3', [3221225472]],
      ['9/0/1/1', [0, 2, 4098, 1502, 5598, 3, 4, 4100, 1504, 5600, 5, 4101, 6, 7, 8, 10, 11, 1511, 12, 13, 4110, 15, 4111, 1515, 5611, 16, 1516, 17, 4113, 18, 4114]],
    ],
  },
  {
    seed: 11, galaxy: '10/263/248/270/0', digest: 'cfe6bd9c9531d24806f8f8f2ca55401ea663c5768c70ff51857550487f2b780a',
    cells: [
      ['13/-2/-7/-6', [16384, 16385, 16386, 16387, 16388, 16389, 16390, 16391, 16392, 16393, 16394, 16395, 16396, 16397, 16398, 16399, 16400, 16401, 16402, 16403]],
      ['1/0/0/0', [2147483650, 3221225572]],
      ['1/7/0/3', [2147483675, 3221235472]],
      ['1/9/0/0', [2147483649, 3221226472]],
      ['1/9/0/1', [2147483654, 3221226472]],
      ['1/9/0/3', [2147483648, 3221226472]],
      ['1/12/0/0', [2147483648, 3221225572]],
      ['1/12/0/3', [2147483648, 3221225572]],
      ['1/15/0/0', [2147483683, 3221226472]],
      ['1/15/0/1', [2147483666, 3221226472]],
      ['1/15/0/3', [2147483658, 3221226472]],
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
