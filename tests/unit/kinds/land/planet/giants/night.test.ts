/** Aurora, lightning and lost air hold the numbers of the old makers (bands.py and beyond.py of cloud/planet-giants). Places against the shader's text: tools/planetary/giant-night.py. */
import { describe, expect, it } from 'vitest';
import { auroraOf, candelas, CELLS, FLASH, FLASHES, flashes, flashList, flashOf, tailOf } from '../../../../../../src/kinds/land/planet/giants/night';
import { linesIn } from '../../../../../../src/core/physics/light/emission/lines';
import { half } from '../../../../../../src/kinds/land/planet/data';

const flat = { channels: [[.4861, .6563, .57].map(um => [um, 1] as [number, number]), [[.55, 1]], [[1.6, 1]]] as [number, number][][], z: 0 };
describe('the night of a giant', () => {
  it('has the old flashes, throw for throw', () => {
    const f = flashes(), sum = (k: 'lon' | 'lat' | 'joules') => f.reduce((a, x) => a + x[k], 0); expect(f).toHaveLength(FLASHES);
    [[0, 31.082921102528687, 42.741044236941555, 8.752438761445623], [2, 219.58154973215687, 54.318619956955985, 8.765137811842516], [419, 108.9669918191835, 53.62504187422053, 8.878323666176616], [839, 288.66775759150283, -15.352988966803673, 8.805486065821777]].forEach(([i, lon, lat, e]) => { expect(f[i!]!.lon).toBeCloseTo(lon!, 9); expect(f[i!]!.lat).toBeCloseTo(lat!, 9); expect(f[i!]!.joules).toBeCloseTo(e!, 9); });
    expect(sum('lon')).toBeCloseTo(150559.4570037408, 5); expect(sum('lat')).toBeCloseTo(6873.049238227113, 7); expect(sum('joules')).toBeCloseTo(7271.028941585414, 7);
  });
  it('lists each flash once, in the cell where it lies, in numbers that half floats hold', () => {
    const l = flashList(), n = CELLS[0] * CELLS[1]; let all = 0; expect(l).toHaveLength(2 * n + FLASH * FLASHES);
    for (let c = 0; c < n; c++) for (let k = l[2 * c]!; k < l[2 * c]! + l[2 * c + 1]!; k++) { const o = 2 * n + FLASH * k; all++; expect(Math.floor((l[o]! + l[o + 1]!) / 2048 * CELLS[0])).toBe(c % CELLS[0]); expect(Math.floor((l[o + 2]! + l[o + 3]!) / 1024 * CELLS[1])).toBe(Math.floor(c / CELLS[0])); }
    expect(all).toBe(FLASHES); expect(Math.max(...l)).toBeLessThanOrEqual(2048); expect(half(2047) - half(2046)).toBe(1);
  });
  it('shines in the lines of hydrogen and in no other band', () => {
    const a = auroraOf(flat), one = linesIn(flat, [[.6563, 1e-5]]); expect(a[0]).toBeGreaterThan(0); expect(a[2]).toBe(0); expect(linesIn(flat, [[.6563, 2e-5]])[0]).toBeCloseTo(2 * one[0], 9);
  });
  it('holds the brightness of the old lightning, and the tail that of its star', () => {
    // The Sun's disc as a black body, cd m-2.
    expect(candelas(5772) / 1.86e9).toBeCloseTo(1, 1); const f = flashOf(flat), t = tailOf(flat, 3400, 1000), u = tailOf(flat, 3400, 2000); expect(f.every(x => x > 0)).toBe(true); t.forEach((x, i) => expect(u[i]! / x).toBeCloseTo(2, 9));
  });
});
