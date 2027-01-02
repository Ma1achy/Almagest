import { describe, expect, it } from 'vitest';
import { grainKernel } from '../../../../../src/engine/render/film/parameters';

// source: the film's grain drawn on a fine lattice and averaged over the pixels: each row of the sum is a row of
// that lattice, so a Gaussian is taken apart into its two directions
const KINDS = {
  colour: [[1, 11.56], [-.9105, 14.15]],
  silver: [[.69981, 5.2568], [.30019, 13.3181]],
} as const;
const CELL = .5;
const along = (sigma: number, mask: (at: number) => number, halfUm: number) => {
  const far = Math.ceil((halfUm + 6 * sigma) / CELL), near = Math.ceil(halfUm / CELL);
  return Float64Array.from({ length: 2 * far }, (_, i) => {
    let sum = 0;
    for (let j = -near; j < near; j++) sum += mask((j + .5) * CELL) * Math.exp(-.5 * ((i - far - j) * CELL / sigma) ** 2);
    return sum / sigma;
  });
};
function square(kind: keyof typeof KINDS, scale: number, pitch: number, [x, y]: readonly [number, number]) {
  const rows = KINDS[kind].map(([share, um]) => ({ share, of: along(um * scale, at => Math.max(0, Math.min(1, (pitch / 2 - Math.abs(at)) / CELL + .5)) / pitch, pitch / 2 + CELL) }));
  const met = (a: Float64Array, b: Float64Array, away: number) => {
    const shift = (b.length - a.length) / 2, step = away * pitch / CELL, whole = Math.floor(step), part = step - whole;
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += a[i]! * ((1 - part) * (b[i + shift + whole] ?? 0) + part * (b[i + shift + whole + 1] ?? 0));
    return sum * CELL;
  };
  return rows.reduce((t, a) => t + rows.reduce((u, b) => u + a.share * b.share * met(a.of, b.of, x) * met(a.of, b.of, y), 0), 0) * CELL ** 2;
}
function round(kind: keyof typeof KINDS, scale: number) {
  const rings = 24 / CELL, far = Math.ceil((24 + 6 * 14.15 * scale) / CELL);
  let sum = 0, area = 0;
  for (let j = -rings; j < rings; j++) for (let i = -rings; i < rings; i++) area += Math.hypot(i + .5, j + .5) <= rings ? 1 : 0;
  const field = new Float64Array((2 * far) ** 2);
  for (const [share, um] of KINDS[kind]) {
    const g = Float64Array.from({ length: 4 * far }, (_, i) => Math.exp(-.5 * ((i - 2 * far) * CELL / (um * scale)) ** 2)), first = new Float64Array((2 * far) ** 2);
    for (let j = -rings; j < rings; j++) for (let x = 0; x < 2 * far; x++) { let s = 0; for (let i = -rings; i < rings; i++) if (Math.hypot(i + .5, j + .5) <= rings) s += g[x - far - i + 2 * far]!; first[(j + far) * 2 * far + x] = s; }
    for (let x = 0; x < 2 * far; x++) for (let y = 0; y < 2 * far; y++) { let s = 0; for (let j = -rings; j < rings; j++) s += first[(j + far) * 2 * far + x]! * g[y - far - j + 2 * far]!; field[y * 2 * far + x]! += share * s / (um * scale) ** 2; }
  }
  for (const v of field) sum += v * v;
  return sum / area ** 2;
}
function ours(pitch: number, silver: boolean, scale: number, [x, y]: readonly [number, number]) {
  const { radius, weights } = grainKernel(pitch, silver, scale);
  let sum = 0;
  const at = (i: number, j: number) => weights[i * i + j * j] ?? 0;
  for (let j = -radius; j <= radius; j++) for (let i = -radius; i <= radius; i++) sum += at(i, j) * at(i + x, j + y);
  return sum;
}

const SIZES = [2, 3, 4, 6, 8, 12, 16, 20, 24, 24.6, 28, 32, 40, 48, 49.1, 64, 90, 120];
describe.each([['colour', 1], ['colour', .79], ['colour', 1.22], ['silver', 1]] as const)('the grain of a %s film, its clouds %s times as wide', (kind, scale) => {
  const rated = round(kind, scale);
  it('is as strong in a pixel as the film is over that pixel', () => {
    for (const pitch of SIZES) expect(Math.abs(Math.sqrt(ours(pitch, kind === 'silver', scale, [0, 0]) / (square(kind, scale, pitch, [0, 0]) / rated)) - 1), `${pitch} um`).toBeLessThan(.03);
  });
  it('hangs together from pixel to pixel as the film does', () => {
    for (const pitch of SIZES) for (const away of [[1, 0], [1, 1], [2, 0], [2, 1]] as const) {
      const own = ours(pitch, kind === 'silver', scale, [0, 0]), whole = square(kind, scale, pitch, [0, 0]);
      expect(Math.abs(ours(pitch, kind === 'silver', scale, away) / own - square(kind, scale, pitch, away) / whole), `${pitch} um, ${away}`).toBeLessThan(.06);
    }
  });
  it("does not jump as the picture is made larger or smaller: each step is the film's own", () => {
    const share = (pitch: number) => Math.sqrt(ours(pitch, kind === 'silver', scale, [0, 0]) / square(kind, scale, pitch, [0, 0]));
    let before = share(2.5);
    for (let pitch = 2.55; pitch <= 120; pitch *= 1.02) {
      const now = share(pitch);
      expect(Math.abs(now / before - 1), `${pitch} um`).toBeLessThan(.005);
      before = now;
    }
  });
});
