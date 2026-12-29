import { describe, expect, it } from 'vitest';
import { cellMix, cellSum, drawOf, mulberry, share, stirLand, stirLate, stirMurmur, stirSky, textWord } from '../../src/core/stirs';
import { Rand, cell, cells, fbm, fbmShort, flat, hash4, lost, noise, noiseAt, slope, space } from '../../src/core/lattice';
import { ember, formPerHertz, formPerNm, radiancePerUm, underPerHertz } from '../../src/core/black-body';
import { pcg3d } from '../../src/core/rng';

// The old copies as they stood in the makers' own files, beside the one that took their place: every place that was accepted by eye hangs on these bits.
const I = Math.imul;
const old = {
  cloudLand: (x: number, y: number, z: number, s: number) => { let h = I(x, 0x8da6b343) ^ I(y, 0xd8163841) ^ I(z, 0xcb1ab31f) ^ I(s, 0x9e3779b9); h ^= h >>> 15; h = I(h, 0x2c1b3c6d); h ^= h >>> 12; h = I(h, 0x297a2d39); return (h ^ (h >>> 15)) >>> 0; },
  lava: (x: number, y: number, z: number, s: number) => { let h = I(x, 0x8da6b343) ^ I(y, 0xd8163841) ^ I(z, 0xcb1ab31f) ^ I(s, 0x9e3779b1); h = I(h ^ (h >>> 15), 0x2c1b3c6d); h = I(h ^ (h >>> 12), 0x297a2d39); return (h ^ (h >>> 15)) >>> 0; },
  lavaBit: (h: number, k: number) => { let q = (h + I(k, 0x9e3779b9)) | 0; q = I(q ^ (q >>> 16), 0x85ebca6b); q = I(q ^ (q >>> 13), 0xc2b2ae35); return ((q ^ (q >>> 16)) >>> 8) / 16777216; },
  hash4: (x: number, y: number, z: number, w: number) => { let h = I(x | 0, 0x8da6b343) + I(y | 0, 0xd8163841) + I(z | 0, 0xcb1ab31f) + I(w | 0, 0x165667b1) | 0; h = I(h ^ (h >>> 15), 0x2c1b3c6d); h = I(h ^ (h >>> 12), 0x297a2d39); return (h ^ (h >>> 15)) >>> 0; },
  plane: (x: number, y: number, s: number) => { let h = (I(x, 0x8da6b343) + I(y, 0xd8163841) + I(s, 0x165667b1)) | 0; h = I(h ^ (h >>> 15), 0x2c1b3c6d); h = I(h ^ (h >>> 12), 0x297a2d39); return h ^ (h >>> 15); },
  bark: (x: number, y: number, s: number) => { let h = (I(x, 0x8da6b343) ^ I(y, 0xd8163841) ^ I(s, 0x165667b1)) | 0; h = I(h ^ (h >>> 15), 0x2c1b3c6d); h = I(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; },
  rockLine: (i: number, s: number) => { let h = I(i, 0x8da6b343) ^ I(s, 0xd8163841); h = I(h ^ (h >>> 15), 0x2c1b3c6d); h = I(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) & 0xffffff) / 16777216; },
  aloft: (a: number, b: number, c: number) => { let h = I(a | 0, 0x9E3779B1) ^ I(b | 0, 0x85EBCA77) ^ I(c | 0, 0xC2B2AE3D); h ^= h >>> 15; h = I(h, 0x2C1B3C6D); h ^= h >>> 12; h = I(h, 0x297A2D39); h ^= h >>> 15; return (h >>> 0) / 4294967296; },
  sky: (h: number) => { h ^= h >>> 16; h = I(h, 0x7feb352d); h ^= h >>> 15; h = I(h, 0x846ca68b); return (h ^ (h >>> 16)) >>> 0; },
  detector: (h: number) => { h = I(h ^ h >>> 16, 0x85ebca6b); h = I(h ^ h >>> 13, 0xc2b2ae35); return (h ^ h >>> 16) >>> 0; },
  people: (s: number, k: number) => { let h = I(s ^ I(k, 0x9e3779b1), 0x85ebca6b); h ^= h >>> 13; h = I(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; },
  words: (k: number[]) => { let h = 0x9e3779b9; for (const v of k) { h = I(h ^ (v | 0), 0x85ebca6b); h ^= h >>> 13; h = I(h, 0xc2b2ae35); h ^= h >>> 16; } return (h >>> 0) / 4294967296; },
  plan: (seed: number) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = I(t ^ t >>> 15, t | 1); t ^= t + I(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; },
  scene: (seed: number) => { let s = seed >>> 0; return () => { s = s + 0x6d2b79f5 >>> 0; let t = I(s ^ s >>> 15, 1 | s); t = t + I(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; },
  gas: (from: number) => { let s = from | 0; return () => { s = I(s, 0x2c9277b5) + 0x3c6ef35f | 0; let h = s; h = I(h ^ (h >>> 16), 0x7feb352d); h = I(h ^ (h >>> 15), 0x4cf5ad43); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }; },
  spots: (a: number, b: number, c: number) => { const u = (x: number) => x >>> 0, l = (v: number) => u(I(u(v), 1664525) + 1013904223); let x = l(a), y = l(b), z = l(c); const stir = () => { x = u(x + I(y, z)); y = u(y + I(z, x)); z = u(z + I(x, y)); }; stir(); x = u(x ^ x >>> 16); y = u(y ^ y >>> 16); z = u(z ^ z >>> 16); stir(); return [x, y, z]; },
};
let state = 7;
const word = () => { state = I(state, 0x2c9277b5) + 0x3c6ef35f | 0; return I(state ^ state >>> 16, 0x7feb352d) ^ state >>> 13; };
/** Whole numbers near nought, over all 32 bits, beyond them, and the ends. */
const whole = (n: number) => [word() % 1000, word(), word() >>> 0, word() * 7, [0, -0, 1, -1, 2 ** 31, -(2 ** 31), 2 ** 32 - 1][(word() >>> 0) % 7]!][n % 5]!;
const some = (scale: number) => word() / 2 ** 31 * scale;

describe('one of each', () => {
  it('stirs whole numbers as every old copy did', () => {
    let wrong = 0;
    const same = (a: number, b: number) => { if (!Object.is(a, b)) wrong++; };
    for (let n = 0; n < 40000; n++) {
      const x = whole(n), y = whole(n + (n >> 3)), z = whole(n + (n >> 5)), s = whole(n + (n >> 7));
      same(stirLand(cellMix(x, y, z) ^ I(s, 0x9e3779b9)) >>> 0, old.cloudLand(x, y, z, s));
      same(stirLand(cellMix(x, y, z) ^ I(s, 0x9e3779b1)) >>> 0, old.lava(x, y, z, s));
      same((stirMurmur(x + I(y, 0x9e3779b9) | 0) >>> 8) / 16777216, old.lavaBit(x, y));
      same(hash4(x, y, z, s), old.hash4(x, y, z, s));
      same(stirLand(cellSum(x, y, 0, s)), old.plane(x, y, s));
      same(share(stirLand(cellMix(x, y, 0) ^ I(s, 0x165667b1))), old.bark(x, y, s));
      same((stirLand(cellMix(x, s, 0)) & 0xffffff) / 16777216, old.rockLine(x, s));
      same(share(stirLand(I(x | 0, 0x9E3779B1) ^ I(y | 0, 0x85EBCA77) ^ I(z | 0, 0xC2B2AE3D))), old.aloft(x, y, z));
      same(stirSky(x) >>> 0, old.sky(x)); same(stirMurmur(x) >>> 0, old.detector(x)); same(drawOf(x, y), old.people(x, y));
      let h = 0x9e3779b9; for (const v of [x, y, z]) h = stirLate(I(h ^ (v | 0), 0x85ebca6b)); same(share(h), old.words([x, y, z]));
      pcg3d(x, y, z).forEach((v, i) => same(v, old.spots(x, y, z)[i]!));
    }
    expect(wrong).toBe(0);
    expect(textWord('') | 0).toBe(2166136261 | 0);
  });
  it('draws the old streams, throw for throw', () => {
    for (let n = 0; n < 200; n++) {
      const seed = whole(n), a = mulberry(seed), b = old.plan(seed), c = old.scene(seed), d = new Rand(seed), e = old.gas(seed);
      for (let k = 0; k < 40; k++) { const v = a(); expect(v).toBe(b()); expect(v).toBe(c()); expect(d.u()).toBe(e()); }
    }
  });
  it('has the noise of land as both old cores had it, slope and all', () => {
    const G = Array.from({ length: 256 }, (_, i) => { const z = 1 - (2 * i + 1) / 256, a = i * 2.399963229728653, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z] as const; });
    for (let n = 0; n < 4000; n++) {
      const p = [some(n % 3 ? 40 : 1e7), some(40), some(40)] as [number, number, number], s = whole(n) | 0, [i, j, k] = p.map(Math.floor) as [number, number, number], x = p[0] - i, y = p[1] - j, z = p[2] - k;
      const f = (t: number) => t * t * t * (t * (t * 6 - 15) + 10), u = f(x), v = f(y), w = f(z);
      let sum = 0;
      for (let c = 0; c < 8; c++) { const a = c & 1, b = c >> 1 & 1, d = c >> 2, g = G[old.hash4(i + a, j + b, k + d, s) & 255]!; sum += (a ? u : 1 - u) * (b ? v : 1 - v) * (d ? w : 1 - w) * (g[0] * (x - a) + g[1] * (y - b) + g[2] * (z - d)); }
      expect(noise(...p, s)).toBe(sum * 5.2423); const was = [...slope];
      expect(noiseAt(i, j, k, x, y, z, s)).toBe(sum * 5.2423); expect([...slope]).toEqual(was);
      expect(space(...p, s)).toBeCloseTo(sum * 5.2423, 9);
      expect(Math.abs(flat(p[0], p[1], s))).toBeLessThan(6);
      cells(...p, s); expect(cell.id).toBeLessThan(2 ** 32); expect(cell.f1).toBeLessThanOrEqual(cell.f2);
    }
    // the two laws of octaves are not one: each land keeps its own
    lost.v = 0; const a = fbm([1234.5, 2, 3], 900, 50, .8, 20, 5, .01), left = lost.v; lost.v = 0; const b = fbmShort([1234.5, 2, 3], 900, 50, .8, 20, 5, .01);
    expect(a).toBeCloseTo(b, 8); expect(left / lost.v).toBeCloseTo(1, 6);
  });
  it('has the black body in every form the makers were accepted with', () => {
    for (let n = 0; n < 4000; n++) {
      const um = .2 + Math.abs(some(12)), T = 30 + Math.abs(some(9000)), nm = um * 1000;
      expect(radiancePerUm(um, T)).toBe(1.191043e8 / (um ** 5 * Math.expm1(14387.77 / (um * T))));
      expect(formPerNm(nm, T)).toBe(1 / (nm ** 5 * (Math.exp(1.4388e7 / (nm * T)) - 1)));
      expect(1 / underPerHertz(um, T)).toBe(1 / (um ** 3 * Math.expm1(14387.769 / (um * T))));
      const x = 14387.77 / (um * T); expect(formPerHertz(um, T)).toBe(um ** -3 / Math.expm1(x));
      const B = (l: number, t: number) => l ** -5 / (Math.exp(14387.8 / (l * t)) - 1), r = B(.61, 1250); expect(ember(T)).toEqual([B(.61, T) / r, B(.55, T) / r, B(.465, T) / r]);
    }
  });
});
