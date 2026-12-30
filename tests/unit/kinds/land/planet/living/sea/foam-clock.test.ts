import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { foamRows, levelsOf } from '../../../../../../../src/kinds/land/planet/living/sea/levels';
import { waterShares } from '../../../../../../../src/kinds/land/planet/living/air/earth';
import { EYE_WAVELENGTHS_UM } from '../../../../../../../src/core/physics/light/filters/cones';
import { half, whole } from '../../../../../../../src/kinds/land/planet/data';
import { answer, seaCore } from '../../../../../../../src/makers/land/sea/core';
import { sheet, SHEET_SQUARES } from '../../../../../../../src/kinds/land/planet/living/sea/plan';

it('has the levels of the core for the wind between two of the table', () => {
  const b = readFileSync(new URL('../../../../../../../src/makers/land/sea/worlds/foam-levels.bin', import.meta.url)), l = levelsOf(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer), pages = [[0, 0, 30], [1, 2, 150], [0, 0, 700], [0, 0, 3000]] as const;
  const a = foamRows(l, 0.1, 9, [1, 0], 5, pages, 2), m = foamRows(l, 0.1, 9.5, [1, 0], 5, pages, 2), z = foamRows(l, 0.1, 10, [1, 0], 5, pages, 2); expect(a[3]).toBe(2); expect(a[23]).toBe(2); expect(foamRows(l, 0.1, 9, [1, 0], 5, null, 2)[3]).toBe(1);
  for (let i = 24; i < 152; i++) { expect(m[i]).toBeCloseTo((a[i]! + z[i]!) / 2, 5); if ((i - 24) % 32) expect(a[i]!).toBeLessThanOrEqual(a[i - 1]! + 1e-6); }
  expect(a.every(Number.isFinite)).toBe(true); expect(foamRows(l, 0.1, 80, [1, 0], 5, pages, 2).every(Number.isFinite)).toBe(true);
});
it('cuts the lace into squares and finds every cell again', () => {
  const c = seaCore.own(), s = sheet(c); expect(s.squares.length).toBe(7); expect(SHEET_SQUARES).toBe(17); c.lace(); const map = answer(c).subarray(891);
  for (const [x, y] of [[0, 0], [255, 256], [777, 130], [1023, 1023]] as const) {
    const q = 4 * (y >> 8) + (x >> 8), at = 4 * ((q * 256 + (y & 255)) * 256 + (x & 255)), o = s.squares[0]!, u = whole(o[at]!) + whole(o[at + 3]!), i = 3 * (y * 1024 + x);
    expect(Math.abs(u - map[i]!)).toBeLessThan(1e-6); expect(Math.abs(whole(o[at + 1]!) + u * u - map[i + 1]!)).toBeLessThan(2e-6); expect(whole(o[at + 2]!)).toBeCloseTo(map[i + 2]!, 2);
  }
  const mean = (d: Uint16Array, from: number, side: number, wide: number) => { let t = 0; for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) { const at = 4 * (y * wide + x + from); t += whole(d[at]!) + whole(d[at + 3]!); } return t / side ** 2; };
  for (const [from, side] of [[0, 16], [16, 8], [24, 4]] as const) expect(mean(s.squares[6]!, from, side, 256)).toBeCloseTo(0.5, 4);
});
it('gives each channel its whole share of the bands of the water', () => {
  for (const s of waterShares({ channels: EYE_WAVELENGTHS_UM.map((um): [number, number][] => [[um, 1]]), z: 0 })) { expect(s).toHaveLength(31); expect(s.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9); expect(s.filter(x => x > 1e-3).length).toBeGreaterThan(8); }
  for (const x of [1, 0.333, -2.5, 6e-6, 0]) expect(whole(half(x))).toBeCloseTo(x, 3);
});
