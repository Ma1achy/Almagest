/**
 * `skyAuto`, the second half (ADR 0118): the deep field's drawing class follows depth, smooth
 * drawings keep half their width edge-on, the field thins at the host, foreground stars carry a
 * temperature tint.
 */
import { describe, expect, it } from 'vitest';
import { presetParams } from '../../src/core/presets';
import { cullGalaxy, hashUnit, skyInputs, thinProb } from '../../src/fallback/kernels/sky';
import { SMOOTH_FLAG, SkyKind, describeSky, ownCatalogue, skyKinds } from '../../src/model/sky';
import { packedLibrary } from '../../src/model/vectors';
import { packNoise } from '../../src/core/noise';
import { cameraOf, viewDesc } from '../../src/view/camera';
import { META } from './support/vectors';

const lib = packedLibrary(META.vectors);
const FG = 4;
const META_FG = { ...META, fgstars: { count: FG } };
const kinds = skyKinds(META);
const TILES = { fgstars: FG, companions: 10 };

describe('skyKinds', () => {
  it('names every item of the sheets, with spirals, smooth and irregular all present', () => {
    expect(kinds.length).toBe(156 + 21 + 10 + 44);
    for (const k of [SkyKind.spiral, SkyKind.smooth, SkyKind.irregular])
      expect(kinds.filter((x) => x === k).length).toBeGreaterThan(5);
  });
});

describe('skyKinds from the sheets', () => {
  it('takes env drawings from their kind and companions as irregular dwarfs', () => {
    const nWhole = META.vectors?.whole?.n ?? 0;
    const env = META.vectors?.env;
    const got = kinds.slice(nWhole, nWhole + (env?.n ?? 0));
    expect(got.length).toBe(21);
    (env?.kind ?? []).forEach((k, i) => {
      expect(got[i]).toBe(k === 'halo' ? SkyKind.smooth : SkyKind.spiral);
    });
    const nCmp = META.vectors?.companions?.n ?? 0;
    const cmp = kinds.slice(nWhole + 21, nWhole + 21 + nCmp);
    expect(cmp.length).toBe(10);
    expect(cmp.every((k) => k === SkyKind.irregular)).toBe(true);
  });
});

describe('the class by depth', () => {
  it('makes the far field more irregular than the near, and is v21 with the flag off', () => {
    const P = presetParams('Deep field', 3, { field: 1, skyAuto: 1 });
    const cat = ownCatalogue(P, kinds.length, TILES, 3, kinds);
    const R = (w: number[]) => Math.hypot(w[0] ?? 0, w[1] ?? 0, w[2] ?? 0);
    const rs = cat.bg.map((g) => R(g.w)).sort((a, b) => a - b);
    const mid = rs[Math.floor(rs.length / 2)] ?? 0;
    const share = (far: boolean) => {
      const s = cat.bg.filter((g) => R(g.w) > mid === far);
      return s.filter((g) => kinds[g.item] === SkyKind.irregular).length / Math.max(1, s.length);
    };
    expect(share(true)).toBeGreaterThan(share(false) + 0.15);
    const off = { ...P, skyAuto: 0 };
    const a = ownCatalogue(off, kinds.length, TILES, 3);
    const b = ownCatalogue(off, kinds.length, TILES, 3, kinds);
    expect(b.bg.map((g) => g.item)).toEqual(a.bg.map((g) => g.item));
  });

  it('flags the smooth drawings in the item words, only with the flag', () => {
    const on = describeSky(presetParams('Deep field', 3, { skyAuto: 1 }), META_FG, lib, FG, 3);
    const off = describeSky(presetParams('Deep field', 3), META_FG, lib, FG, 3);
    const flagged = (w?: Uint32Array) => [...(w ?? [])].filter((x) => (x & SMOOTH_FLAG) !== 0);
    expect(flagged(on?.items).length).toBe(kinds.filter((k) => k === SkyKind.smooth).length);
    expect(flagged(off?.items).length).toBe(0);
  });
});

describe('the thinning at the host', () => {
  const countOne = (skyAuto: number, near: boolean, seed: number) => {
    const P = presetParams('Deep field', seed, { field: 1, skyAuto });
    const S = describeSky(P, META_FG, lib, FG, seed);
    if (!S) throw new Error('no sky');
    const X = skyInputs(
      S,
      { V: viewDesc(cameraOf(P), 0, 0, 0), key: seed, wobble: 0, nDotPool: 0, massive: false },
      new Uint32Array(0),
      new Float32Array(0),
      packNoise(),
    );
    let n = 0;
    for (let b = 0; b < S.nBg; b++) {
      const v = cullGalaxy(X, b);
      if (!v) continue;
      const d = Math.hypot(v.qx - 400, v.qy - 400);
      if (near ? d < 110 : d > 300) n++;
    }
    return n;
  };
  /** summed over seeds: one field has only a few galaxies near the host */
  const count = (skyAuto: number, near: boolean) => {
    let n = 0;
    for (let s = 1; s <= 80; s++) n += countOne(skyAuto, near, s);
    return n;
  };

  it('removes galaxies behind the host and keeps those outside it', () => {
    expect(count(1, true)).toBeLessThan(count(0, true) * 0.92);
    expect(count(1, false)).toBeGreaterThan(0);
  });

  it('follows the host surface density: an inclined disc is thinned along its major axis', () => {
    const at = (incl: number, pa: number, dx: number, dy: number) => {
      const P = presetParams('Deep field', 5, { skyAuto: 1, incl, pa });
      const V = viewDesc(cameraOf(P), 0, 0, 0);
      return thinProb(V, 1 + 2 * P.bulge, 400 + dx, 400 + dy, V.scale ?? 84);
    };
    // pa 0: the disc's major axis lies along the plate's x (the minor, foreshortened one along y)
    const major = at(75, 0, 150, 0);
    const minor = at(75, 0, 0, 150);
    expect(Math.abs(major - minor)).toBeGreaterThan(0.08);
    // the kept share rises outwards, from the floor at the centre to 1 far out
    const out = [0, 60, 120, 240, 480].map((d) => at(60, 0, d, 0));
    for (let i = 1; i < out.length; i++)
      expect(out[i] as number).toBeGreaterThanOrEqual(out[i - 1] as number);
    expect(out[0]).toBeLessThan(0.3);
    expect(out[4]).toBeGreaterThan(0.99);
    // a face-on disc is round
    expect(at(0, 0, 150, 0)).toBeCloseTo(at(0, 0, 0, 150), 2);
  });

  it('hashes a galaxy number to [0, 1)', () => {
    for (const b of [0, 1, 17, 5999]) {
      const u = hashUnit(b);
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThan(1);
    }
    expect(hashUnit(1)).toBe((Math.imul(1, 2654435761) >>> 8) / 16777216);
  });
});

describe('star tints', () => {
  it('has cool stars many, hot stars few, and none with the flag off', () => {
    const P = presetParams('Deep field', 9, { fgstars: 1, skyAuto: 1 });
    const t = ownCatalogue(P, 10, TILES, 9).fg.map((s) => s.tint ?? 0);
    expect(t.length).toBeGreaterThan(50);
    expect(t.every((x) => x >= 2 && x <= 10)).toBe(true);
    expect(t.filter((x) => x <= 5).length).toBeGreaterThan(t.filter((x) => x >= 8).length * 2);
    const off = ownCatalogue({ ...P, skyAuto: 0 }, 10, TILES, 9).fg;
    expect(off.every((s) => !s.tint)).toBe(true);
  });
});
