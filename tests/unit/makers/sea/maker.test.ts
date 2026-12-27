import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { answer, COASTS, PLACES, planOf, seaCore, type Band } from '../../../../src/makers/sea/core';

/** What the same doors answer in a native build of the same files, bit by bit (makers/sea/core/examples/numbers.rs). */
const native = readFileSync(new URL('../../../fixtures/sea-maker/native.txt', import.meta.url), 'utf8').trim().split('\n').map(l => new Float32Array(Uint32Array.from(l.split(' '), x => parseInt(x, 16)).buffer));
const apart = (a: Float32Array, b: Float32Array) => { expect(a.length).toBe(b.length); return a.reduce((m, x, i) => { expect(Number.isFinite(x)).toBe(true); return Math.max(m, Math.abs(x - b[i]!)); }, 0); };
it('makes the waves of the old program', () => {
  const c = seaCore.own(); c.sea(9.81, 9, 0.6, 5e5, 48, 1e9, 7, 128, 4, 0.05); c.fill(60); expect(apart(answer(c), native[0]!)).toBe(0);
  c.waves(-40, 13, 3.7, 1.9, 40, 0.05); expect(apart(answer(c), native[1]!)).toBeLessThan(1e-5); c.waves(200, -90, 41, 17, 20, 4); expect(apart(answer(c), native[2]!)).toBeLessThan(1e-5);
});
it('solves its coasts in as many steps, with the same surf', () => {
  const c = seaCore.own();
  COASTS.forEach((name, k) => { c.coast(k, 1.3, 9, 1.2, 200, 96, 0, 20, 6); expect(apart(answer(c), native[3 + 2 * k]!), name).toBe(0); c.surf(-120, -60, 6.1, 4.3, 30, 41); expect(apart(answer(c), native[4 + 2 * k]!), name).toBeLessThan(5e-3); });
});
it('hands over its bands: the same waves, summed here, are the height that it reads', () => {
  const c = seaCore.own(); c.sea(9.81, 9, 0.6, 5e5, 48, 1e9, 7, 64, 4, 0.05); c.fill(0); const height = answer(c)[0]!, p = planOf(c);
  expect(p.bands.length).toBe(4); expect(p.height).toBe(height); expect(p.winds).toBe(161); expect(p.finer.length).toBe(161); p.bands.slice(1).forEach((b, i) => expect(b.first).toBeCloseTo(p.bands[i]!.last, 3));
  for (const b of p.bands) { expect(b.amplitudes.length).toBe(2 * b.cells ** 2); expect(b.strength[18]).toBeCloseTo(1, 5); /* made for 9 m/s */ expect(b.along).toBeGreaterThan(b.across); }
  // Height variance of all bands: half the sum of squares, as random waves have it.
  const all = p.bands.reduce((s, b) => s + b.amplitudes.reduce((t, x) => t + x * x, 0) / 4, 0); expect(4 * Math.sqrt(all) / height).toBeGreaterThan(0.6); expect(4 * Math.sqrt(all) / height).toBeLessThan(1.5);
});
/** Height at a place as the passes read it (sea-read.wgsl `moved`): bands, patches and the lattice of corners are the core's; a tile's cells are summed here, wave by wave, and read with straight lines between them. */
function height(bands: readonly Band[], way: number, x: number, y: number): number {
  let h = 0;
  for (const b of bands) {
    const N = b.cells, waves: [number, number, number, number][] = []; for (let ky = 0; ky < N; ky++) for (let kx = 0; kx < N; kx++) { const e = 2 * (ky * N + kx), A = b.amplitudes[e]!, B = b.amplitudes[e + 1]!; if (A || B) waves.push([kx < N / 2 ? kx : kx - N, ky < N / 2 ? ky : ky - N, A, B]); }
    const cell = (i: number, j: number) => { let s = 0; for (const [kx, ky, A, B] of waves) { const f = 2 * Math.PI * (kx * i + ky * j) / N; s += A * Math.cos(f) - B * Math.sin(f); } return s; };
    const v = y / (b.patch * 0.8660254), u = x / b.patch - 0.5 * v, i = Math.floor(u), j = Math.floor(v), p = u - i, q = v - j;
    const corners = (p + q < 1 ? [[i, j, 1 - p - q], [i + 1, j, p], [i, j + 1, q]] : [[i + 1, j + 1, p + q - 1], [i, j + 1, 1 - p], [i + 1, j, 1 - q]]).map(([a, c, w]) => [a!, c!, w! * w! * (3 - 2 * w!)] as const), sum = Math.hypot(...corners.map(c => c[2]));
    for (const [a, c, w] of corners) {
      if (w / sum < 0.02) continue;     // so little of a patch is left out by both
      const o = 4 * ((c + 128) * 256 + a + 128), t = way + b.patches[o]!, m = b.patches[o + 3]! > 0.5 ? -1 : 1, X = x - (a + 0.5 * c) * b.patch, Y = y - c * b.patch * 0.8660254, tu = ((Math.cos(t) * X + Math.sin(t) * Y) / b.side + b.patches[o + 1]!) * N, tv = (m * (Math.cos(t) * Y - Math.sin(t) * X) / b.side + b.patches[o + 2]!) * N;
      const I = Math.floor(tu), J = Math.floor(tv), f = tu - I, g = tv - J;
      h += w / sum * b.strength[18]! * ((cell(I, J) * (1 - f) + cell(I + 1, J) * f) * (1 - g) + (cell(I, J + 1) * (1 - f) + cell(I + 1, J + 1) * f) * g);
    }
  }
  return h;
}
it('lays its patches where the old reader has them: the same height at the same place', () => {
  const c = seaCore.own(); c.sea(9.81, 9, 0.6, 5e5, 48, 1e9, 7, 128, 2, 12); c.fill(0); const p = planOf(c); expect(p.bands[0]!.patches.length).toBe(4 * 65536);
  const off = ([[3, 5], [-140, 260], [811, -77], [-402, -333], [95, 640], [-1270, 48]] as const).map(([x, y]) => { c.waves(x, y, 0, 0, 1, 0.01); return Math.abs(height(p.bands, 0.6, x, y) - answer(c)[0]!) / p.height; });
  for (const x of off) expect(x).toBeLessThan(1e-3);
}, 60000);
it('breaks its waves into the same foam, and opens it into the same lace', () => {
  const c = seaCore.own(); c.sea(9.81, 11, 0.6, 5e5, 48, 1e9, 7, 128, 4, 0.05); c.foam(60, 11, 11, 0.6, 30, 400, 0, 0, 0, 0, 96, 0.6); expect(apart(answer(c), native[13]!)).toBeLessThan(1e-4);
  c.froth(-20, 9, 1.3, 0.4, 30, 0.1); expect(apart(answer(c), native[14]!)).toBeLessThan(2e-3); c.froth(-300, 90, 31, -7, 30, 3); expect(apart(answer(c), native[15]!)).toBeLessThan(2e-3);
  c.foam_page(0); expect(answer(c).length).toBe(2 * 96 * 96); c.cover(3, -8, 0.21, 0.13, 40, 0.4, 0.05); expect(apart(answer(c), native[16]!)).toBeLessThan(1e-4);
}, 60000);
it('lights the same water through the old eye, and a flat channel through any other', () => {
  const c = seaCore.own(); c.water(0.12, 0, 0, 0, 1); const old = answer(c); expect(apart(old, native[17]!)).toBeLessThan(1e-5); expect(old.length).toBe(3 * (2 + 16 + 32));
  // One band alone in each channel: the light let through is that band's own, a plain exponential of the length.
  const one = new Float32Array(93); [20, 15, 5].forEach((band, q) => { one[31 * q + band] = 1; }); new Float32Array(c.memory.buffer, c.room(93), 93).set(one); c.water(0.12, 0, 0, 0, 0); const o = answer(c), through = (k: number, q: number) => o[54 + 3 * k + q]!;
  for (const q of [0, 1, 2]) { expect(through(0, q)).toBeCloseTo(1, 6); const l = (k: number) => { const u = k / 32; return 4 * u / (1 - u); }; expect(Math.log(through(16, q)) / l(16)).toBeCloseTo(Math.log(through(8, q)) / l(8), 2); for (let k = 1; k < 16; k++) expect(o[6 + 3 * k + q]!).toBeGreaterThan(o[3 + 3 * k + q]!); }
  expect(through(16, 0)).toBeLessThan(through(16, 2));
});
it('solves the living coast and moves its surf as the native build does', () => {
  const c = seaCore.own();
  (['strand', 'shingle'] as const).forEach((name, k) => {
    const t = performance.now(); c.land(PLACES.indexOf(name), 48); const ms = performance.now() - t, about = answer(c); if (process.env.SHOW) console.log('LAND', name, ms.toFixed(0), 'ms', [...about].map(x => x.toFixed(2)).join(' ')); expect(apart(about, native[18 + 2 * k]!), name).toBe(0); expect(about[10]).toBeGreaterThan(0);
    c.land_surf(-30, -20, 2.3, 1.1, 40, 4000, 0.05); expect(apart(answer(c), native[19 + 2 * k]!), name).toBeLessThan(1e-3); c.land_map(); expect(answer(c).length).toBe(29 * 48 * 48);
  });
  // Asked again later and then for the first moment: the same surf, for it is a function of the clock alone.
  c.land_surf(-30, -20, 2.3, 1.1, 40, 4000, 0.05); const now = answer(c); c.land_surf(-30, -20, 2.3, 1.1, 40, 4711.3, 0.05); expect(apart(answer(c), now)).toBeGreaterThan(0.05); c.land_surf(-30, -20, 2.3, 1.1, 40, 4000, 0.05); expect(apart(answer(c), now)).toBe(0);
}, 120000);
