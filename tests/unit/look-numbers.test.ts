/** The numbers of a look (look-common.wgsl) lie side by side: its own parts, the white balance, an old film, and the film of a world beside a look for galaxies. A merge once laid the white over the film without a clash. */
import { expect, it } from 'vitest';
import { LOOKS, OLD_FILMS, whiteFor } from '../../src/graph/looks';
import { LOOK_FLOATS, lookUniform } from '../../src/photometric/gpu/look';
import common from '../../src/shaders/photometric/look-common.wgsl?raw';

const own = lookUniform(LOOKS.gallery, 500, 1), wrote = (u: Float32Array, over: Float32Array) => new Set([...u.keys()].filter(i => u[i] !== over[i]));
/** No number of these is 0, so every place it goes to is seen. */
const white = { to: 5800, auto: true, matrix: [[1, 2, 3], [4, 5, 6], [7, 8, 9]] } as NonNullable<ReturnType<typeof whiteFor>>;
it('gives each part places of its own', () => {
  const w = wrote(lookUniform(LOOKS.gallery, 500, 1, white), own), f = wrote(lookUniform(LOOKS.gallery, 500, 1, undefined, LOOKS.world), own);
  expect([...w].sort((a, b) => a - b)).toEqual([20, 21, 22, 23, 24, 25, 26, 28, 29, 30]); expect(Math.min(...f)).toBeGreaterThanOrEqual(32); expect([...f].filter(i => w.has(i))).toEqual([]);
  const both = lookUniform(LOOKS.gallery, 500, 1, white, LOOKS.world); for (const i of w) expect(both[i], `${i}`).toBe(lookUniform(undefined, 500, 1, white)[i]); for (const i of f) expect(both[i], `${i}`).toBe(lookUniform(LOOKS.gallery, 500, 1, undefined, LOOKS.world)[i]);
  const lit = wrote(lookUniform(LOOKS.gallery, 500, 1, undefined, undefined, { share: 1, zone: .8 }), own), lens = wrote(lookUniform(LOOKS.gallery, 500, 1, undefined, { ...LOOKS.world, film: 'cinematic-light' }), own); expect(Math.min(...lit)).toBe(64); expect(Math.max(...lit)).toBe(79); expect([...lens].filter(i => lit.has(i))).toEqual([]); expect(Math.max(...lens)).toBe(87);
  const film = OLD_FILMS['planet-surfaces'].curve; expect([...both.subarray(44, 50)]).toEqual([film.a, film.b, film.c, film.d, film.e, film.gain].map(Math.fround));
});
it('has them where the shader reads them', () => {
  const rows = [...common.slice(common.indexOf('struct LookUniform')).split('\n}')[0]!.replace(/\/\/.*/g, '').matchAll(/(\w+): vec4f/g)].map(m => m[1]!); expect(4 * rows.length).toBe(LOOK_FLOATS);
  expect(Object.fromEntries(['m0', 'tone', 'w0', 'mix0', 'curve', 'curve_', 'q0', 'day0', 'film', 'lens', 'halo'].map(n => [n, 4 * rows.indexOf(n)]))).toEqual({ m0: 0, tone: 12, w0: 20, mix0: 32, curve: 44, curve_: 48, q0: 52, day0: 64, film: 76, lens: 80, halo: 84 });
});
