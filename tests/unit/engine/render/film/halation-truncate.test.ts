import { expect, it } from 'vitest';
import { loadTable, stencils } from '../../../../../src/engine/render/film/halation';
import { library } from '../../../../../src/makers/cosmos/galaxy/spectrum/film-device';
import { truncateTaps } from '../../../../../src/engine/render/film/halation/taps';
import type { Medium } from '../../../../../src/makers/cosmos/galaxy/spectrum/film-device';

it('keeps the same strongest halation taps at every speed and each level sum', async () => {
  await loadTable('cinestill');
  const stock = library.find(m => (m as Medium).id === 'cinestill') as Medium;
  const record = 72;
  const speeds = [0, 1, 2].map(speed => stencils(stock, 11.9, undefined, undefined, speed, true).levels);
  let before = 0, after = 0;
  for (let i = 0; i < speeds[0]!.length; i++) {
    const rows = speeds.map(levels => levels[i]!);
    const kept = truncateTaps(rows, record);
    before += rows[0]!.length / record;
    after += kept[0]!.length / record;
    for (const [speed, row] of kept.entries()) {
      expect(row.length).toBe(kept[0]!.length);
      for (let t = 0; t < row.length / record; t++) {
        expect(row[t * record]).toBe(kept[0]![t * record]);
        expect(row[t * record + 1]).toBe(kept[0]![t * record + 1]);
      }
      for (let k = 0; k < record; k++) {
        if (k % 36 < 4) continue;
        let a = 0, b = 0;
        for (let t = 0; t < rows[speed]!.length / record; t++) a += rows[speed]![t * record + k]!;
        for (let t = 0; t < row.length / record; t++) b += row[t * record + k]!;
        expect(b).toBeCloseTo(a, 6);
      }
    }
  }
  expect(after).toBeLessThan(0.85 * before);
});
