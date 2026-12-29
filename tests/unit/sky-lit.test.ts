/**
 * `skyLit` (ADR 0132): the deep field and its lenses by the literature
 * (docs/research/deep-field-stars-lensing.md). Each rule with its number, measured over Deep field
 * seeds as the engine draws them; and the flag off is the drawing before it.
 */
import { describe, expect, it } from 'vitest';
import { presetParams } from '../../src/core/presets';
import { LIT_RING_PER_RE, RING_R_PAGE, lensRingOverrides } from '../../src/core/lens-ring';
import { cullGalaxy, fgSpikes, fgStar, skyInputs } from '../../src/fallback/kernels/sky';
import { LIT_QUAD_SHARE, quadOrDouble } from '../../src/core/lens-mix';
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
import { LIT_DOT_FILL, LIT_SPIKE_SHORT, LIT_SPIKE_SLOTS, LIT_SPIKE_W } from '../../src/model/sky';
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
    const sb = new ArrayBuffer(Math.max(1, S.nFg * LIT_SPIKE_SLOTS) * 32);
    const sp = { F: new Float32Array(sb), U: new Uint32Array(sb) };
    const tmp = new Float32Array(8);
    for (let i = 0; i < S.nFg; i++)
      if (
        fgStar(X, i, tmp, new Uint32Array(tmp.buffer), 0, sp) ||
        sp.F[i * LIT_SPIKE_SLOTS * 8 + 4]
      )
        stars++;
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
/**
 * The faint count slope dlogN/dm: galaxies per 0.5 mag (m = −5 log appR, constant surface
 * brightness), a least-squares fit over the 2 mag up to the median galaxy
 */
function faintSlope(appR: number[]) {
  const ms = appR.map((a) => -5 * Math.log10(a));
  const m0 = Math.min(...ms);
  const h: number[] = [];
  for (const m of ms) {
    const i = Math.floor((m - m0) / 0.5);
    h[i] = (h[i] ?? 0) + 1;
  }
  // the window ends at the median galaxy: the faint half's rise, not the plate's cut-off beyond it
  let pk = 0;
  for (let c = 0; pk < h.length; pk++) {
    c += h[pk] ?? 0;
    if (c >= ms.length / 2) break;
  }
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = Math.max(0, pk - 4); i <= pk; i++)
    if ((h[i] ?? 0) > 0) {
      xs.push(i * 0.5);
      ys.push(Math.log10(h[i] ?? 1));
    }
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  xs.forEach((x, k) => {
    num += (x - mx) * ((ys[k] ?? 0) - my);
    den += (x - mx) * (x - mx);
  });
  return num / den;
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
  it('counts keep rising at the faint end: about 0.3 a magnitude to the plate’s limit (was ≈ 0.1)', () => {
    expect(faintSlope(off.appR)).toBeLessThan(0.2);
    const lit = faintSlope(on.appR);
    expect(lit).toBeGreaterThan(0.25);
    expect(lit).toBeLessThan(0.45);
  });

  it('makes the faint population blue and white, the passive red a minority', () => {
    const tints: number[] = [];
    for (let s = 1; s <= SEEDS; s++)
      for (const g of ownCatalogue(deep(s, 1), kinds.length, TILES, s, kinds).bg)
        tints.push(g.tint ?? 0);
    const red = tints.filter((t) => t >= 1 && t <= 5).length;
    const blueWhite = tints.filter((t) => t >= 6 && t <= 11).length;
    expect(tints.every((t) => t >= 3 && t <= 11)).toBe(true);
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
    // the brightest 5% (size over depth): the local, bright galaxies of the literature's ≲10%
    const nearest = [...all]
      .sort((a, b) => b.rad / depth(b.w) - a.rad / depth(a.w))
      .slice(0, Math.floor(all.length / 20));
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

describe('rule 7: quads and doubles in a surprise', () => {
  /** the images of the source brighter than |μ| 0.05 (the central one is fainter) */
  const images = (P: ReturnType<typeof presetParams>) => {
    const M = lensModel(P, 1);
    const thE = P.lensR;
    const sa = (P.lensSrcA * Math.PI) / 180;
    const bx = P.lensSrc * thE * Math.cos(sa);
    const by = P.lensSrc * thE * Math.sin(sa);
    const h = 1e-6;
    const jac = (x: number, y: number) => {
      const d0 = deflection(M, x, y);
      const dx = deflection(M, x + h, y);
      const dy = deflection(M, x, y + h);
      return {
        d0,
        a: 1 - (dx[0] - d0[0]) / h,
        b: -(dy[0] - d0[0]) / h,
        c: -(dx[1] - d0[1]) / h,
        d: 1 - (dy[1] - d0[1]) / h,
      };
    };
    const found: [number, number][] = [];
    for (let gx = -1.6; gx <= 1.6; gx += 0.2)
      for (let gy = -1.6; gy <= 1.6; gy += 0.2) {
        let x = gx * thE;
        let y = gy * thE;
        let ok = false;
        for (let it = 0; it < 40; it++) {
          const J = jac(x, y);
          const fx = x - J.d0[0] - bx;
          const fy = y - J.d0[1] - by;
          if (Math.hypot(fx, fy) < 1e-9) {
            ok = true;
            break;
          }
          const det = J.a * J.d - J.b * J.c;
          if (!Number.isFinite(det) || det === 0) break;
          x -= (J.d * fx - J.b * fy) / det;
          y -= (-J.c * fx + J.a * fy) / det;
        }
        if (!ok) continue;
        const J = jac(x, y);
        // the odd central image (faint, at the core) is rule 6's, not a quad's or a double's
        if (Math.abs(1 / (J.a * J.d - J.b * J.c)) < 0.05 || Math.hypot(x, y) < 0.2 * thE) continue;
        if (!found.some(([u, v]) => Math.hypot(u - x, v - y) < 1e-4)) found.push([x, y]);
      }
    return found.length;
  };
  const LENSES = ['Lens: Einstein ring', 'Lens: a quad', 'Lens: giant arc'];

  it('draws a quarter quads (1:3) and keeps the Einstein cross a quad', () => {
    let quads = 0;
    const n = 400;
    const P = presetParams('Lens: a quad', 1, { skyLit: 1 });
    for (let i = 0; i < n; i++)
      if ((quadOrDouble('Lens: a quad', P, (i + 0.5) / n, 0.5).lensSrc ?? 1) < 0.2) quads++;
    expect(quads / n).toBeCloseTo(LIT_QUAD_SHARE, 2);
    const cross = presetParams('Lens: Einstein cross (quasar)', 1);
    expect(quadOrDouble('Lens: Einstein cross (quasar)', cross, 0.9, 0.5)).toEqual({});
    const cluster = presetParams('Lens: galaxy cluster', 1);
    expect(quadOrDouble('Lens: galaxy cluster', cluster, 0.9, 0.5)).toEqual({});
  });

  it('gives four bright images for a quad and two for a double, as the page draws the lens', () => {
    for (const name of LENSES) {
      const base = presetParams(name, 1, {
        lensAuto: 1,
        skyLit: 1,
        ...lensRingOverrides(name, true),
      });
      for (const u2 of [0, 0.5, 1]) {
        const quad = { ...base, ...quadOrDouble(name, base, 0, u2) };
        const dbl = { ...base, ...quadOrDouble(name, base, 0.99, u2) };
        expect(images(quad), `${name} quad u2=${String(u2)}`).toBe(4);
        expect(images(dbl), `${name} double u2=${String(u2)}`).toBe(2);
      }
    }
  });
});

describe('rule 4: spikes', () => {
  const spikesOf = (jwst: boolean, size: number) => {
    const F = new Float32Array(LIT_SPIKE_SLOTS * 8);
    fgSpikes(jwst, 400, 400, size, 1, 0, F, new Uint32Array(F.buffer), 0);
    const out: { len: number; w: number; ang: number }[] = [];
    for (let j = 1; j < LIT_SPIKE_SLOTS; j++) {
      const o = j * 8;
      const len = Math.hypot(F[o + 4] ?? 0, F[o + 5] ?? 0) * LIT_DOT_FILL;
      if (len === 0) continue;
      out.push({
        len,
        w: Math.hypot(F[o + 6] ?? 0, F[o + 7] ?? 0) * LIT_DOT_FILL,
        ang: Math.atan2(F[o + 5] ?? 0, F[o + 4] ?? 0),
      });
    }
    return out;
  };

  it('lengthens with brightness at one width: twice as long every 1.5 mag', () => {
    const faint = spikesOf(false, 10);
    const bright = spikesOf(false, 10 * Math.pow(10, 0.2 * 1.5));
    expect(faint.length).toBe(4);
    for (let j = 0; j < 4; j++) {
      expect((bright[j]?.len ?? 0) / (faint[j]?.len ?? 1)).toBeCloseTo(2, 2);
      expect(bright[j]?.w).toBeCloseTo(LIT_SPIKE_W, 4);
      expect(faint[j]?.w).toBeCloseTo(LIT_SPIKE_W, 4);
    }
  });

  it('draws HST four at right angles, JWST six at 60° and two short ones across', () => {
    const deg = (a: number) => Math.round(((a * 180) / Math.PI + 360) % 360);
    expect(spikesOf(false, 20).map((s) => deg(s.ang))).toEqual([0, 90, 180, 270]);
    const j = spikesOf(true, 20);
    expect(j.map((s) => deg(s.ang))).toEqual([90, 150, 210, 270, 330, 30, 0, 180]);
    expect((j[6]?.len ?? 0) / (j[0]?.len ?? 1)).toBeCloseTo(LIT_SPIKE_SHORT, 3);
  });

  it('gives every lit star the same spike angle, and no drawn star', () => {
    const P = deep(2, 1);
    const S = describeSky(P, META_FG, lib, FG, 2);
    if (!S) throw new Error('no sky');
    const X = skyInputs(
      S,
      { V: viewDesc(cameraOf(P), 0, 0, 0), key: 2, wobble: 0, nDotPool: 0, massive: false },
      new Uint32Array(0),
      new Float32Array(0),
      packNoise(),
    );
    const sb = new ArrayBuffer(Math.max(1, S.nFg * LIT_SPIKE_SLOTS) * 32);
    const sp = { F: new Float32Array(sb), U: new Uint32Array(sb) };
    const tmp = new Float32Array(8);
    let drawn = 0;
    for (let i = 0; i < S.nFg; i++)
      if (fgStar(X, i, tmp, new Uint32Array(tmp.buffer), 0, sp)) drawn++;
    expect(drawn).toBe(0);
    const angs = new Set<number>();
    for (let i = 0; i < S.nFg; i++) {
      const o = (i * LIT_SPIKE_SLOTS + 1) * 8;
      if (sp.F[o + 4] || sp.F[o + 5])
        angs.add(Math.round(Math.atan2(sp.F[o + 5] ?? 0, sp.F[o + 4] ?? 0) * 1e4));
    }
    expect(angs.size).toBe(1);
  });
});
