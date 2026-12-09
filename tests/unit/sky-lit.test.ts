/**
 * `skyLit` (ADR 0132): the deep field and its lenses by the literature
 * (docs/research/deep-field-stars-lensing.md). Each rule with its number, measured over Deep field
 * seeds as the engine draws them; and the flag off is the drawing before it.
 */
import { describe, expect, it } from 'vitest';
import { presetParams } from '../../src/core/presets';
import { LIT_RING_PER_RE, RING_R_PAGE, lensRingOverrides } from '../../src/core/lens-ring';
import { cullGalaxy, fgStar, skyInputs } from '../../src/fallback/kernels/sky';
import {
  BG_WORDS,
  LIT_DISC_MAX,
  SkyKind,
  describeSky,
  ownCatalogue,
  packBg,
  skyCounts,
  skyKinds,
} from '../../src/model/sky';
import { packedLibrary } from '../../src/model/vectors';
import { packNoise } from '../../src/core/noise';
import { deflection, lensModel } from '../../src/sim/lens';
import { cameraOf, viewDesc } from '../../src/view/camera';
import { META } from './support/vectors';

const lib = packedLibrary(META.vectors);
const FG = 4;
const META_FG = { ...META, fgstars: { count: FG } };
const kinds = skyKinds(META);
const TILES = { fgstars: FG, companions: 10 };
const SEEDS = 12;
const deep = (s: number, lit: number) =>
  presetParams('Deep field', s, { skyAuto: 1, depthAuto: 1, skyLit: lit });
const depth = (w: readonly number[]) => Math.hypot(w[0] ?? 0, w[1] ?? 0, w[2] ?? 0);

/** what a view of the field shows, summed over seeds */
function survey(lit: number) {
  const appR: number[] = [];
  let stars = 0;
  let pairs = 0;
  let pairsRand = 0;
  for (let s = 1; s <= SEEDS; s++) {
    const P = deep(s, lit);
    const S = describeSky(P, META_FG, lib, FG, s);
    if (!S) throw new Error('no sky');
    const X = skyInputs(
      S,
      { V: viewDesc(cameraOf(P), 0, 0, 0), key: s, wobble: 0, nDotPool: 0, massive: false },
      new Uint32Array(0),
      new Float32Array(0),
      packNoise(),
    );
    const tmp = new Float32Array(8);
    for (let i = 0; i < S.nFg; i++) if (fgStar(X, i, tmp, new Uint32Array(tmp.buffer), 0)) stars++;
    const pts: [number, number][] = [];
    for (let b = 0; b < S.nBg; b++) {
      const v = cullGalaxy(X, b);
      if (!v) continue;
      appR.push(v.appR);
      pts.push([v.qx, v.qy]);
    }
    for (let i = 0; i < pts.length; i++)
      for (let j = i + 1; j < pts.length; j++) {
        const a = pts[i] as [number, number];
        const b = pts[j] as [number, number];
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 25) pairs++;
      }
    const n = pts.length;
    pairsRand += (((n * (n - 1)) / 2) * Math.PI * 25 * 25) / (800 * 800);
  }
  appR.sort((a, b) => a - b);
  return { appR, stars, galaxies: appR.length, pairExcess: pairs / pairsRand };
}

/** dlogN/dm between two quantiles of the apparent sizes, with m = −5 log appR at fixed surface brightness */
function countSlope(sorted: number[], lo: number, hi: number) {
  const a = sorted[Math.floor(sorted.length * lo)] ?? 1;
  const b = sorted[Math.floor(sorted.length * hi)] ?? 1;
  return Math.log10((1 - lo) / (1 - hi)) / (5 * Math.log10(b / a));
}

const off = survey(0);
const on = survey(1);

describe('the flag off', () => {
  it('draws the catalogue before it: no tint, no disc word', () => {
    for (let s = 1; s <= 3; s++) {
      const cat = ownCatalogue(deep(s, 0), kinds.length, TILES, s, kinds);
      expect(cat.bg.every((g) => g.tint === undefined && g.disc === undefined)).toBe(true);
      const u = new Uint32Array(packBg(cat.bg).buffer);
      for (let i = 0; i < cat.bg.length; i++) expect(u[i * BG_WORDS + 11]).toBe(0);
    }
  });

  it('keeps the lens presets as ADR 0128 drew them', () => {
    expect(lensRingOverrides('Lens: Einstein ring')).toEqual(
      lensRingOverrides('Lens: Einstein ring', false),
    );
    expect(lensRingOverrides('Lens: Einstein ring').re).toBe(0.21);
  });
});

describe('rule 1: counts and colours', () => {
  it('counts rise faster per magnitude than before (faint 0.14 → ≥ 0.2, bright ≈ 0.4)', () => {
    expect(countSlope(off.appR, 0.1, 0.5)).toBeLessThan(0.18);
    expect(countSlope(on.appR, 0.1, 0.5)).toBeGreaterThan(0.2);
    const bright = countSlope(on.appR, 0.5, 0.95);
    expect(bright).toBeGreaterThan(0.33);
    expect(bright).toBeLessThan(0.55);
  });

  it('makes the faint population blue and white, the passive red a minority', () => {
    const tints: number[] = [];
    for (let s = 1; s <= SEEDS; s++)
      for (const g of ownCatalogue(deep(s, 1), kinds.length, TILES, s, kinds).bg)
        tints.push(g.tint ?? 0);
    const red = tints.filter((t) => t >= 1 && t <= 5).length;
    const blueWhite = tints.filter((t) => t >= 6 && t <= 11).length;
    expect(tints.every((t) => t >= 3 && t <= 10)).toBe(true);
    expect(red / tints.length).toBeGreaterThan(0.08);
    expect(red / tints.length).toBeLessThan(0.3);
    expect(blueWhite).toBeGreaterThan(3 * red);
  });
});

describe('rule 2: dimming, sizes and the irregulars by depth', () => {
  const cats = [1, 2, 3, 4, 5, 6].map((s) =>
    ownCatalogue(deep(s, 1), kinds.length, TILES, s, kinds),
  );
  const all = cats.flatMap((c) => c.bg);
  const sorted = [...all].sort((a, b) => depth(a.w) - depth(b.w));
  const third = Math.floor(sorted.length / 3);
  const near = sorted.slice(0, third);
  const far = sorted.slice(-third);
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

  it('takes a far disc’s outskirts first: its last radius shrinks with depth', () => {
    const dn = mean(near.map((g) => g.disc ?? 0));
    const df = mean(far.map((g) => g.disc ?? 0));
    expect(dn).toBeGreaterThan(df * 1.4);
    expect(Math.max(...all.map((g) => g.disc ?? 0))).toBeLessThanOrEqual(Math.fround(LIT_DISC_MAX));
  });

  it('shrinks the early types faster than the late', () => {
    const ratio = (k: number) =>
      mean(far.filter((g) => kinds[g.item] === k).map((g) => g.rad)) /
      mean(near.filter((g) => kinds[g.item] === k).map((g) => g.rad));
    expect(ratio(SkyKind.smooth)).toBeLessThan(ratio(SkyKind.spiral));
  });

  it('has irregulars ≲ 15% near and the most common class far', () => {
    const irr = (gs: typeof all) =>
      gs.filter((g) => kinds[g.item] === SkyKind.irregular).length / gs.length;
    const nearest = sorted.slice(0, Math.floor(sorted.length / 20));
    expect(irr(nearest)).toBeLessThan(0.15);
    expect(irr(far)).toBeGreaterThan(0.45);
  });
});

describe('rule 3: clustering', () => {
  it('gathers galaxies in pairs and groups: close pairs well above a uniform field', () => {
    expect(off.pairExcess).toBeLessThan(1.2);
    expect(on.pairExcess).toBeGreaterThan(2);
  });
});

describe('rule 4: stars', () => {
  it('keeps stars rare beside the galaxies (catalogue ≈ 1:40, view ≤ 1:6, was ≈ 1:1)', () => {
    const P = deep(1, 1);
    const c = skyCounts(P);
    expect(c.fg).toBeLessThanOrEqual(Math.ceil(c.bg / 40));
    expect(off.stars / off.galaxies).toBeGreaterThan(0.6);
    expect(on.stars / on.galaxies).toBeLessThan(0.17);
  });

  it('draws faint stars white-yellow to orange-red, never blue', () => {
    const t: number[] = [];
    for (let s = 1; s <= SEEDS; s++)
      for (const st of ownCatalogue(deep(s, 1), kinds.length, TILES, s, kinds).fg)
        t.push(st.tint ?? 0);
    expect(t.length).toBeGreaterThan(20);
    expect(t.every((x) => x >= 2 && x <= 7)).toBe(true);
  });
});

describe('rule 5: the ring per effective radius', () => {
  it('puts the ring at θE/Re = 1.3, the top of SLACS’ range, on every galaxy-scale lens', () => {
    for (const name of ['Lens: Einstein ring', 'Lens: a quad', 'Lens: giant arc']) {
      const o = lensRingOverrides(name, true);
      expect(o.lensR).toBe(RING_R_PAGE);
      expect((o.lensR ?? 0) / (o.re ?? 1)).toBeCloseTo(LIT_RING_PER_RE, 1);
      // and the lens galaxy is an elliptical
      expect(presetParams(name, 1).bulge).toBe(1);
    }
  });
});

describe('rule 7: a double', () => {
  it('has unequal fluxes, the fainter image nearer the lens', () => {
    const P = presetParams('Lens: Einstein ring', 1, { lensAuto: 1, lensShear: 0 });
    const M = lensModel(P, 1);
    const beta: [number, number] = [0.35 * P.lensR, 0.1 * P.lensR];
    const solve = (x: number, y: number) => {
      for (let i = 0; i < 60; i++) {
        const h = 1e-5;
        const F = (a: number, b: number): [number, number] => {
          const d = deflection(M, a, b);
          return [a - d[0] - beta[0], b - d[1] - beta[1]];
        };
        const [f0, f1] = F(x, y);
        const [ax, ay] = F(x + h, y);
        const [bx, by] = F(x, y + h);
        const j00 = (ax - f0) / h;
        const j10 = (ay - f1) / h;
        const j01 = (bx - f0) / h;
        const j11 = (by - f1) / h;
        const det = j00 * j11 - j01 * j10;
        x -= (j11 * f0 - j01 * f1) / det;
        y -= (-j10 * f0 + j00 * f1) / det;
      }
      const h = 1e-5;
      const d0 = deflection(M, x, y);
      const dx = deflection(M, x + h, y);
      const dy = deflection(M, x, y + h);
      const a = 1 - (dx[0] - d0[0]) / h;
      const b = -(dy[0] - d0[0]) / h;
      const c = -(dx[1] - d0[1]) / h;
      const d = 1 - (dy[1] - d0[1]) / h;
      return { r: Math.hypot(x, y), mu: Math.abs(1 / (a * d - b * c)) };
    };
    const n = Math.hypot(...beta);
    const outer = solve(beta[0] + (P.lensR * beta[0]) / n, beta[1] + (P.lensR * beta[1]) / n);
    const inner = solve(beta[0] - (P.lensR * beta[0]) / n, beta[1] - (P.lensR * beta[1]) / n);
    expect(inner.r).toBeLessThan(outer.r);
    expect(inner.mu).toBeLessThan(outer.mu * 0.8);
  });
});
