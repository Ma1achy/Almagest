import { createHash } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { nextTurn } from '../../../../src/core/workers/turn';
import { starAtAddress } from '../../../../src/search/distance/addressed';
import * as decoded from '../../../../src/session/galaxy/star';
import * as leaves from '../../../../src/makers/cosmos/galaxy/subsystems/stars/starfield/tree/individuals';
import { NONE } from '../../../../src/universe/common';

// source: starAtAddress at tick zero with the young stars of 1cae19c1d, SHA-256 of JSON address and answer pairs.
// source: 1cae19c1d drew the young stars again, each group with fewer or other members, so 23 of the 210 stars named here before were gone; stars that are there took their places, and the digests are of that day's code.
const samples = [
  {
    seed: 1, galaxy: '10/273/448/247/0', digest: 'e78070c89a92620b4f247e5c7b5f4ce10905c18e36d422328495a670c202d4f6',
    cells: [
      ['14/-7/-21/-7', [16384, 16385, 16386]],
      ['1/0/0/0', [2147483688, 3221226472]],
      ['1/3/0/0', [2147483659, 3221226472]],
      ['1/3/0/1', [2147483708, 3221226472]],
      ['1/3/0/3', [2147483664, 3221226472]],
      ['1/7/0/0', [2147483745, 3221226472]],
      ['1/0/0/1', [2147483667, 3221226472]],
      ['1/7/0/3', [2147483732, 3221226472]],
      ['1/9/0/0', [2147483650, 3221225572]],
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
    seed: 1, galaxy: '10/35/-9/-16/0', digest: '7175ebbaea81769665c39b83ac8737316e026f40a203d5cd2b300ece92bbe9f3',
    cells: [
      ['12/-4/-6/-1', [16384, 16385, 16386, 16387, 16388, 16389, 16390, 16391, 16392, 16393, 16394, 16395, 16396, 16397, 16398]],
      ['1/4/0/0', [2147483698, 3221226472]],
      ['1/11/0/0', [2147483653, 3221226472]],
      ['1/11/0/1', [2147483669, 3221226472]],
      ['1/11/0/3', [2147483655, 3221226472]],
      ['1/15/0/3', [2147483654, 3221226472]],
      ['1/24/0/0', [2147483659, 3221226472]],
      ['1/24/0/3', [2147483667, 3221226472]],
      ['1/25/0/0', [2147483657, 3221226472]],
      ['1/25/0/1', [2147483657, 3221226472]],
      ['1/25/0/3', [2147483650, 3221225572]],
      ['1/-1/0/0', [3221225472]],
      ['1/-1/0/1', [3221225472]],
      ['1/-1/0/2', [3221225472]],
      ['1/-1/0/3', [3221225472]],
      ['9/0/1/1', [0, 2, 4098, 1502, 5598, 3, 4, 4100, 1504, 5600, 5, 4101, 6, 7, 8, 10, 11, 1511, 12, 13, 4110, 15, 4111, 1515, 5611, 16, 1516, 17, 4113, 18, 4114]],
    ],
  },
  {
    seed: 11, galaxy: '10/263/248/270/0', digest: '95f9ca72e487b1fdd59f031ddc3f85eb0b17aa7b47ffdbc526f9d262b23bbbae',
    cells: [
      ['13/-2/-7/-6', [16384, 16385, 16386, 16387, 16388, 16389, 16390, 16391, 16392, 16393, 16394, 16395, 16396, 16397, 16398, 16399, 16400, 16401, 16402, 16403]],
      ['1/2/0/1', [2147483776, 3221226472]],
      ['1/7/0/3', [2147483716, 3221226472]],
      ['1/9/0/0', [2147483649, 3221226472]],
      ['1/9/0/1', [2147483654, 3221226472]],
      ['1/9/0/3', [2147483648, 3221226472]],
      ['1/12/0/0', [2147483648, 3221225572]],
      ['1/12/0/3', [2147483648, 3221225572]],
      ['1/15/0/0', [2147483675, 3221226472]],
      ['1/15/0/1', [2147483690, 3221226472]],
      ['1/15/0/3', [2147483649, 3221226472]],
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
