/**
 * `spiralLit` (ADR 0130), the two rules #57 left: a barred ringed galaxy's outer ring at 2.19 times
 * its inner one (Buta & Combes 1996; Comerón et al. 2014), and the disc and bulge dimming with
 * inclination (Driver et al. 2007, arXiv:0704.2140).
 */
import { describe, expect, it } from 'vitest';
import {
  barLenOf,
  OUTER_RING_ALWAYS,
  OUTER_RING_Q,
  outerRingOf,
  outerRingRate,
  ringROf,
  type Params,
} from '../../src/core/params';
import { PRESET_NAMES, PRESETS, presetParams } from '../../src/core/presets';
import { litRingRate, surprise } from '../../src/ui/surprise';
import { ribbonModel, runRibbons } from '../../src/fallback/kernels/ribbons';
import { runVectors, vectorInputs } from '../../src/fallback/kernels/vector';
import { CURVE_STATE_WORDS, CurveFlag, DIM_ROLES, ribUniform } from '../../src/model/ribbons';
import { DIM_ATLASES, VINST_WORDS, vectorView } from '../../src/model/vectors';
import { INSTANCE_WORDS, inclKeep, noCulls, runProject } from '../../src/fallback/kernels/project';
import { cameraOf, viewDesc } from '../../src/view/camera';
import { Cls, runStipple } from '../../src/fallback/kernels/stipple';
import { SampleFlag } from '../../src/model/classes';
import { buildScene } from '../../src/model/scene';
import { META, META_STROKES } from './support/vectors';

const mag = (t: number) => -2.5 * Math.log10(t);
const ALL = { stars: true, merger: true, lens: true };
/** a seeded uniform source for Surprise (mulberry32, as tests/unit/ui-page.test.ts) */
const mulberry = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** stars at the outer ring's (elliptical) radius over those in bands either side of it */
function outerPeak(seed: number, spiralLit: number) {
  const P = presetParams('Barred spiral', seed, { spiralLit, ring: OUTER_RING_ALWAYS });
  const Ro = outerRingOf({ ...P, spiralLit: 1 });
  const across = (seed & 1) === 0;
  const { f32, u32, n } = runStipple(buildScene(P, META).galaxy);
  let on = 0;
  let side = 0;
  for (let i = 0; i < n; i++) {
    if ((u32[i * 8 + 3] ?? 0) === Cls.none) continue;
    const x = (f32[i * 8] ?? 0) / (across ? OUTER_RING_Q : 1);
    const y = (f32[i * 8 + 1] ?? 0) / (across ? 1 : OUTER_RING_Q);
    const d = Math.hypot(x, y) - Ro;
    if (Math.abs(d) < 0.1) on++;
    else if (Math.abs(d) > 0.3 && Math.abs(d) < 0.4) side++;
  }
  return { P, Ro, ratio: on / Math.max(1, side) };
}

describe('the outer ring (spiralLit)', () => {
  it('lies at 2.19 times the inner ring, about twice the bar or more, and not without the flag', () => {
    const P = presetParams('Barred spiral', 7, { spiralLit: 1, ring: OUTER_RING_ALWAYS });
    expect(outerRingOf(P) / ringROf(P)).toBeCloseTo(2.19, 3);
    expect(outerRingOf(P) / barLenOf(P)).toBeGreaterThan(1.8);
    expect(outerRingOf({ ...P, spiralLit: 0 })).toBe(0);
    expect(outerRingOf({ ...P, ring: 0 })).toBe(0);
    expect(outerRingOf({ ...P, merger: 1 })).toBe(0);
  });

  it('is drawn for a seed-chosen share of ringed galaxies, more often barred and early', () => {
    const share = (over: Partial<Params>) => {
      let k = 0;
      for (let s = 1; s <= 4000; s++)
        if (outerRingOf(presetParams('Barred spiral', s, { spiralLit: 1, ...over })) > 0) k++;
      return k / 4000;
    };
    const barred = share({});
    const P = presetParams('Barred spiral', 1, { spiralLit: 1 });
    expect(Math.abs(barred - outerRingRate(P))).toBeLessThan(0.025);
    const plain = share({ bar: 0 });
    expect(plain).toBeLessThan(barred);
    expect(barred / plain).toBeGreaterThan(1.15);
    expect(share({ bulge: 0.4 })).toBeGreaterThan(barred + 0.05);
    // ARRAKIS: outer rings in 16% of galaxies, inner in 35%, so about 0.46 given a ring
    expect(outerRingRate({ bar: 0, bulge: 0 })).toBeCloseTo(0.27, 2);
    expect(outerRingRate({ bar: 1, bulge: 0.4 })).toBeCloseTo(0.69, 2);
  });

  it("is always drawn for the 'Ringed' preset, whose ring is its subject", () => {
    for (let s = 1; s <= 300; s++)
      expect(outerRingOf(presetParams('Ringed', s, { spiralLit: 1 }))).toBeGreaterThan(0);
  });

  it('comes, with Surprise drawing rings at the literature rate, to about 16% of disc galaxies', () => {
    const shares = (lit: boolean) => {
      let disc = 0;
      let ringed = 0;
      let outer = 0;
      for (let i = 1; i <= 4000; i++) {
        const { P } = surprise(mulberry(i), PRESET_NAMES, ALL, lit);
        if (P.merger || P.lens > 0 || P.bulge >= 0.9) continue;
        disc++;
        if (P.ring > 0.1) ringed++;
        if (outerRingOf({ ...P, spiralLit: 1 }) > 0) outer++;
      }
      return { ringed: ringed / disc, outer: outer / disc };
    };
    // ARRAKIS (Comerón et al. 2014): inner rings in 35% of disc galaxies, outer rings in 16%
    const lit = shares(true);
    expect(lit.ringed).toBeGreaterThan(0.3);
    expect(lit.ringed).toBeLessThan(0.4);
    expect(lit.outer).toBeGreaterThan(0.13);
    expect(lit.outer).toBeLessThan(0.2);
    // v21's 12% draw is kept without the flag
    expect(shares(false).ringed).toBeLessThan(0.26);
    // the ring's chance rises with the bar and the bulge
    expect(litRingRate(0.8, 0.1)).toBeGreaterThan(litRingRate(0, 0.1));
    expect(litRingRate(0, 0.4)).toBeGreaterThan(litRingRate(0, 0.05));
  });

  it("keeps Surprise's random sequence: with and without the flag only arms and ring differ", () => {
    let differ = 0;
    for (let i = 1; i <= 500; i++) {
      const a = surprise(mulberry(i), PRESET_NAMES, ALL, false);
      const b = surprise(mulberry(i), PRESET_NAMES, ALL, true);
      expect(b.preset).toBe(a.preset);
      expect({ ...b.P, arms: 0, ring: 0 }).toEqual({ ...a.P, arms: 0, ring: 0 });
      if (PRESETS[a.preset]?.ring !== undefined) expect(b.P.ring).toBe(a.P.ring);
      if (a.P.ring !== b.P.ring) differ++;
    }
    expect(differ).toBeGreaterThan(20);
  });

  it('gathers stars on its ellipse, across the bar or along it by the seed', () => {
    for (const seed of [6, 7]) {
      const on = outerPeak(seed, 1);
      const off = outerPeak(seed, 0);
      expect(on.ratio).toBeGreaterThan(1.6 * off.ratio);
    }
  });
});

describe('dimming with inclination (spiralLit)', () => {
  it('keeps all the light face-on, and edge-on dims the disc ~0.9 mag and the bulge ~1.8 mag', () => {
    expect(inclKeep(1, false)).toBeCloseTo(1, 4);
    expect(inclKeep(1, true)).toBeCloseTo(1, 4);
    expect(mag(inclKeep(0, false))).toBeGreaterThan(0.8);
    expect(mag(inclKeep(0, false))).toBeLessThan(1.1);
    expect(mag(inclKeep(0, true))).toBeGreaterThan(1.6);
    expect(mag(inclKeep(0, true))).toBeLessThan(2.0);
  });

  it('falls with inclination, the bulge faster than the disc', () => {
    let pd = 1;
    let pb = 1;
    for (const i of [0, 30, 50, 60, 70, 80, 90]) {
      const ci = Math.cos((i * Math.PI) / 180);
      const d = inclKeep(ci, false);
      const b = inclKeep(ci, true);
      expect(d).toBeLessThanOrEqual(pd + 1e-6);
      expect(b).toBeLessThanOrEqual(pb + 1e-6);
      expect(b).toBeLessThanOrEqual(d + 1e-4);
      pd = d;
      pb = b;
    }
    // mild at 60° (half the light path is still short), strong past 80°
    expect(mag(inclKeep(0.5, false))).toBeLessThan(0.25);
  });

  it('marks disc and bulge samples for the view tier with the flag, and none without', () => {
    const count = (spiralLit: number) => {
      const P = presetParams('Grand design', 7, { spiralLit });
      const { u32, n } = runStipple(buildScene(P, META).galaxy);
      let d = 0;
      let b = 0;
      for (let i = 0; i < n; i++) {
        const w = u32[i * 8 + 3] ?? 0;
        if (w & SampleFlag.dimDisc) d++;
        if (w & SampleFlag.dimBulge) b++;
      }
      return { d, b };
    };
    expect(count(0)).toEqual({ d: 0, b: 0 });
    const on = count(1);
    expect(on.d).toBeGreaterThan(1000);
    expect(on.b).toBeGreaterThan(100);
  });

  it('reaches every light: halo, knots, clump marks and drawn stars carry a dim flag too', () => {
    const P = presetParams('Barred spiral', 7, { spiralLit: 1, ring: OUTER_RING_ALWAYS });
    const G = buildScene(P, META).galaxy;
    const { u32, n } = runStipple(G);
    let marks = 0;
    let rstars = 0;
    for (let i = 0; i < n; i++) {
      const w = u32[i * 8 + 3] ?? 0;
      if ((w & 0xff) === Cls.none) continue;
      expect(w & (SampleFlag.dimDisc | SampleFlag.dimBulge)).not.toBe(0);
      if (i >= G.g.n) marks++;
      if ((w & 0xff) === Cls.rstar) rstars++;
    }
    expect(marks).toBeGreaterThan(50);
    expect(rstars).toBeGreaterThan(10);
  });

  it('shares the loss between fewer, smaller and paler marks, so ink falls as T', () => {
    const P = presetParams('Grand design', 7, { spiralLit: 1, dust: 0 });
    const G = buildScene(P, META).galaxy;
    const samples = runStipple(G);
    const C = noCulls(7);
    C.c.incl_dim = 1;
    const look = (incl: number) => {
      const cam = cameraOf({ ...P, incl });
      return {
        ci: Math.cos((incl * Math.PI) / 180),
        r: runProject(viewDesc(cam, 0, samples.n, samples.n), samples, C),
      };
    };
    const face = look(0);
    const tilt = look(80);
    let expected = 0;
    let base = 0;
    let got = 0;
    let kept = 0;
    let all = 0;
    let keptWant = 0;
    for (let i = 0; i < samples.n; i++) {
      const w = samples.u32[i * 8 + 3] ?? 0;
      const cls = w & 0xff;
      if (cls === Cls.none || cls === Cls.rstar || (face.r.classes[i] ?? Cls.none) === Cls.none)
        continue;
      const T = inclKeep(tilt.ci, (w & SampleFlag.dimBulge) !== 0);
      const io = i * INSTANCE_WORDS;
      // a sprite's alpha is its fractional part: alpha + 2 · tint (ADR 0091)
      const alphaOf = (s: Float32Array) => {
        const v = s[io + 3] ?? 0;
        return v - 2 * Math.floor(v / 2);
      };
      const a = Math.hypot(face.r.f32[io + 4] ?? 0, face.r.f32[io + 5] ?? 0) ** 2;
      const ink0 = a * alphaOf(face.r.f32);
      base += ink0;
      expected += ink0 * T;
      all++;
      keptWant += Math.sqrt(T);
      if ((tilt.r.classes[i] ?? Cls.none) === Cls.none) continue;
      kept++;
      got +=
        Math.hypot(tilt.r.f32[io + 4] ?? 0, tilt.r.f32[io + 5] ?? 0) ** 2 * alphaOf(tilt.r.f32);
    }
    // ink (count × area × alpha) falls as T; the count alone as T^0.5
    expect(got / base / (expected / base)).toBeGreaterThan(0.95);
    expect(got / base / (expected / base)).toBeLessThan(1.05);
    expect(kept / keptWant).toBeGreaterThan(0.97);
    expect(kept / keptWant).toBeLessThan(1.03);
    expect(all).toBeGreaterThan(5000);
  });

  it("dims the galaxy's line-work by the disc's law, and not the dust", () => {
    const P = presetParams('Barred spiral', 7, { spiralLit: 1, ring: OUTER_RING_ALWAYS });
    const scene = buildScene(P, META_STROKES);
    const R = scene.ribbons;
    const G = scene.galaxy;
    const alphas = (incl: number) => {
      const cam = cameraOf({ ...P, incl });
      const rib = ribUniform(R, cam, P, G.g.n_dot_pool);
      const rv = runRibbons(ribbonModel(R, G.pool, G.dotBase), viewDesc(cam, 0, 1, 1), rib);
      return { a: rv.stateF, ci: viewDesc(cam, 0, 1, 1).cos_i ?? 1 };
    };
    const face = alphas(0);
    const tilt = alphas(75);
    const cu = new Uint32Array(R.curveBuf);
    let dimmed = 0;
    for (let c = 0; c < R.nCurves; c++) {
      const fl = cu[c * 12 + 3] ?? 0;
      if (fl & CurveFlag.edgeAlpha) continue;
      const a0 = face.a[c * CURVE_STATE_WORDS + 5] ?? 0;
      const a1 = tilt.a[c * CURVE_STATE_WORDS + 5] ?? 0;
      const k0 = fl & CurveFlag.dim ? inclKeep(face.ci, false) : 1;
      const k1 = fl & CurveFlag.dim ? inclKeep(tilt.ci, false) : 1;
      expect(a1 / k1).toBeCloseTo(a0 / k0, 5);
      if (fl & CurveFlag.dim) dimmed++;
    }
    expect(dimmed).toBeGreaterThanOrEqual(2);
    // which roles: the light, not the dust
    expect([...DIM_ROLES]).toEqual(
      expect.arrayContaining(['arm', 'ring', 'bar', 'spur', 'outline', 'edge-on']),
    );
    expect(DIM_ROLES.has('dust-wisp') || DIM_ROLES.has('lane-ring')).toBe(false);
    // without the flag, no curve is marked
    const off = buildScene({ ...P, spiralLit: 0 }, META_STROKES).ribbons;
    const cuOff = new Uint32Array(off.curveBuf);
    for (let c = 0; c < off.nCurves; c++) expect((cuOff[c * 12 + 3] ?? 0) & CurveFlag.dim).toBe(0);
  });

  it("dims the galaxy's placed drawings (arms, rings, bars, envelopes) by the same law", () => {
    const P = presetParams('Barred spiral', 7, { spiralLit: 1, ring: OUTER_RING_ALWAYS });
    const scene = buildScene(P, META);
    const G = scene.galaxy;
    const D = scene.vectors;
    const view = (Q: Params, incl: number) =>
      vectorView(D, Q, scene.variation, META, cameraOf({ ...Q, incl }), G.g.key, G.g.n_dot_pool);
    const on = view(P, 75);
    const off = view({ ...P, spiralLit: 0 }, 75);
    const fOn = new Float32Array(on.inst);
    const uOff = new Uint32Array(off.inst);
    const keep = Math.fround(inclKeep(Math.fround(Math.cos((75 * Math.PI) / 180)), false));
    let dimmed = 0;
    on.rows.forEach((r, i) => {
      const a = fOn[i * VINST_WORDS + 22] ?? 0;
      if (DIM_ATLASES.has(r.atlas)) {
        expect(a).toBeCloseTo(keep, 6);
        dimmed++;
      } else expect(a).toBe(0);
      expect(uOff[i * VINST_WORDS + 22]).toBe(0);
    });
    expect(dimmed).toBeGreaterThan(0);
    // and the expansion draws them at that alpha
    const vo = runVectors(vectorInputs(D.lib, on, G.pool, G.dotBase, G.noise));
    let low = 0;
    for (let k = 0; k < vo.nCaps; k++) if ((vo.caps[k * 8 + 5] ?? 1) < 1) low++;
    expect(low).toBeGreaterThan(0);
  });
});
