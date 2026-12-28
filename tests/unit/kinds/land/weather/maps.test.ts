import { expect, it } from 'vitest';
import { ACROSS, cut, dirOn, INNER, RIM, windowOf } from '../../../../../src/kinds/land/weather/columns/windows';
import { DOME, domeLevel, DOME_LEVELS, domeWords, elevation, onDome } from '../../../../../src/kinds/land/weather/march/dome/index';
import { DOME_TILE, domeTiles } from '../../../../../src/kinds/land/weather/march/dome/tiles';
import { BANDS_UM, bandShares } from '../../../../../src/engine/render/worlds/weather-files';
import { pictureWords, type SheetAt, type Vector3 } from '../../../../../src/kinds/land/weather/march/sky';

const R = 6371, unit = (v: number[]): Vector3 => { const l = Math.hypot(...v); return [v[0]! / l, v[1]! / l, v[2]! / l]; };
const at = (lon: number, lat: number): Vector3 => { const a = lat * Math.PI / 180, o = lon * Math.PI / 180; return [Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)]; };
it('a tile is a whole number of clear blocks and of workgroups', () => { expect(INNER % 8).toBe(0); expect(ACROSS % 8).toBe(0); expect(ACROSS).toBe(INNER + 2 * RIM); });
it('gives a tile every place of the weather that its texels read, at the seam and the poles too', () => {
  const pages: SheetAt[] = [{ c: at(-69.5, 4), half: 540, size: 3600 }, { c: at(179.9, 10), half: 1900, size: 2400 }, { c: at(20, 89), half: 1900, size: 2400 }, { c: at(-118, -24), half: 11000, size: 6000 }, { c: at(-40, -72), half: 400, size: 512 }];
  for (const s of pages) for (const wide of [2048, 1152]) for (let k = 0; k < 30; k++) {
    const x0 = Math.floor((k * 0.618 % 1) * (s.size - INNER) / 8) * 8 - RIM, y0 = Math.floor((k * 0.755 % 1) * (s.size - INNER) / 8) * 8 - RIM, b = windowOf(s, R, x0, y0, ACROSS, wide, 3), high = wide / 2;
    expect(b.w).toBeLessThanOrEqual(wide); expect(b.y).toBeGreaterThanOrEqual(0); expect(b.y + b.h).toBeLessThanOrEqual(high);
    for (let q = 0; q < 60; q++) {
      const d = dirOn(s, R, x0 + (q * 37) % ACROSS, y0 + (q * 53) % ACROSS); if (Math.hypot((x0 + (q * 37) % ACROSS + 0.5 - s.size / 2), (y0 + (q * 53) % ACROSS + 0.5 - s.size / 2)) * 2 * s.half / s.size / R > 3) continue;
      const x = Math.floor((Math.atan2(d[1], d[0]) / (2 * Math.PI) + 0.5) * wide - 0.5), y = Math.floor((0.5 - Math.asin(d[2]) / Math.PI) * high - 0.5);
      for (const o of [-1, 0, 1, 2]) { const col = (((x + o - b.x) % wide) + wide) % wide, row = Math.min(Math.max(y + o, 0), high - 1) - b.y; expect(col, `column of ${JSON.stringify(s)}`).toBeLessThan(b.w); expect(row).toBeGreaterThanOrEqual(0); expect(row).toBeLessThan(b.h); }
    }
  }
});
it('cuts a window that goes over the seam', () => {
  const wide = 8, map = Float32Array.from({ length: wide * 4 * 2 }, (_, i) => i), o = cut(map, wide, 2, 1, { x: 7, y: 1, w: 3, h: 2 });
  expect([...o]).toEqual([(1 * 8 + 7) * 2, 1 * 8 * 2, (1 * 8 + 1) * 2, (2 * 8 + 7) * 2, 2 * 8 * 2, (2 * 8 + 1) * 2]); expect(unit([2, 0, 0])).toEqual([1, 0, 0]);
});
it('gives the ten bands to the channels with nothing lost', () => {
  const list: [number, number][] = [[0.42, 1], [0.459, 3], [0.51, 2]], s = bandShares(list), sum = s.reduce((a, b) => a + b, 0), mid = s.reduce((a, b, i) => a + b * BANDS_UM[i]!, 0);
  expect(sum).toBeCloseTo(1, 12); expect(mid).toBeCloseTo((0.42 + 3 * 0.459 + 2 * 0.51) / 6, 12); expect(bandShares([[1.4, 1]])[9]).toBe(1); expect(bandShares([[0.8, 1]], 1)).toEqual(bandShares([[0.4, 1]]));
  expect(bandShares([])).toEqual(new Array(10).fill(0));
});
it('lays the view on the frame under the eye', () => {
  const f = new Float32Array(pictureWords({ at: [1, 0, 0], altKm: 10, axes: [[0, 1, 0], [0, 0, -1], [1, 0, 0]], focalPx: 700, width: 640, height: 400, held: 3, x: 8, y: 4, ends: true, shares: [0, 1, 2].map(k => Array.from({ length: 10 }, (_, l) => 100 * k + l)) }));
  expect([...f.slice(0, 16)]).toEqual([1, 0, 0, 700, 0, -1, 0, 640, 0, 0, 1, 400, 0, 0, 10, 3]); expect([...new Uint32Array(f.buffer, 64, 4)]).toEqual([8, 4, 3, 1]); expect([...f.slice(56, 60)]).toEqual([9, 109, 209, 0]);
});
it("finds a direction on the sky's dome where the pass drew it", () => {
  for (const [i, j] of [[0, 0], [511, 3], [700, 128], [1023, 255]] as const) { const el = elevation((j + 0.5) / DOME[1]), a = 2 * Math.PI * (i + 0.5) / DOME[0], [u, v] = onDome([Math.cos(el) * Math.cos(a), Math.cos(el) * Math.sin(a), Math.sin(el)]); expect(u * DOME[0] - 0.5).toBeCloseTo(i, 6); expect(v * DOME[1] - 0.5).toBeCloseTo(j, 6); }
  expect(onDome([1, 0, -0.2])[1]).toBe(0);
});
it('reads a wider patch of sky from a coarser level, never past the last', () => {
  const d: [number, number, number] = [0.8, 0, 0.6], fine = domeLevel(d, 1e-4); expect(fine).toBe(0); expect(domeLevel(d, 0.1)).toBeGreaterThan(domeLevel(d, 0.03)); expect(domeLevel(d, 0.1) - domeLevel(d, 0.05)).toBeCloseTo(1, 6); expect(domeLevel(d, 9)).toBeLessThan(DOME_LEVELS - 1);
  expect(DOME[1] >> DOME_LEVELS - 1).toBeGreaterThanOrEqual(8);
});
it('tells the dome its bands, its height and its tile', () => {
  const b = domeWords({ shares: [0, 1, 2].map(k => Array.from({ length: 10 }, (_, l) => 100 * k + l)), altKm: 0.03, x: 64, y: 32 }), f = new Float32Array(b); expect([...f.slice(36, 40)]).toEqual([9, 109, 209, 0]); expect(f[40]).toBeCloseTo(0.03, 7); expect([...new Uint32Array(b, 176, 4)]).toEqual([64, 32, ...DOME]);
});
it("draws every texel of the sky's dome once", () => {
  const seen = new Uint8Array(DOME[0] * DOME[1]); for (const [x, y] of domeTiles()) for (let j = 0; j < DOME_TILE; j++) for (let i = 0; i < DOME_TILE; i++) seen[(y + j) * DOME[0] + x + i]!++;
  expect(seen.every(n => n === 1)).toBe(true);
});
