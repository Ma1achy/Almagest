import { describe, expect, it } from 'vitest';
import { ALPHA_B, PC_CM } from '../../../../../../src/makers/galaxy/physics/gas/light/ionisation';
import {
  buildFrontMap, clusterQ, C_II, ionisedDensity, ionisedShare, MYR_S, octDecode, octEncode, octWrap, Q_PER_SFR,
  shellVolume, solveMean, windRadius, type FrontMap, type GasDensity,
} from '../../../../../../src/makers/galaxy/physics/nebular/front';
import { packFrontMap, walkHii, type HiiRegion } from '../../../../../../src/kinds/nebula/hii/map';

/** Lumpy gas: fixed plane waves in log density, no noise library needed. */
export const lumpy = (n0: number, sigma: number, scale = 1): GasDensity => {
  const w = Array.from({ length: 40 }, (_, i) => {
    const d = octDecode((i * 0.618) % 1, (i * 0.755) % 1), k = 1.2 * 1.09 ** i / scale;
    return { k: d.map(x => x * k), p: i * 2.4, a: k ** -0.8 };
  });
  const norm = Math.sqrt(w.reduce((s, x) => s + x.a ** 2 / 2, 0));
  return (d, r) => n0 * Math.exp(sigma * w.reduce((s, x) =>
    s + x.a * Math.sin(r * (d[0] * x.k[0]! + d[1] * x.k[1]! + d[2] * x.k[2]!) + x.p), 0) / norm - sigma * sigma / 2);
};
/** Photons/s that leave the region, from parallel rays on a grid that is finer toward the star (`bunch`). */
function emitted(g: HiiRegion, px: number, rays = 90, accuracy = 1, bunch = 3) {
  const axis = [0.36, 0.48, 0.8];
  const H = 1.4 * g.map.maxR, u = [0.8, -0.6, 0], v = [0.48, 0.64, -0.6];
  let sum = 0, knots = 0, hit = 0;
  const warp = (i: number) => { const a = bunch * (2 * (i + 0.5) / rays - 1); return [Math.sinh(a) / Math.sinh(bunch) * H, Math.cosh(a) * bunch / Math.sinh(bunch) * 2 * H / rays]; };
  for (let j = 0; j < rays; j++) for (let i = 0; i < rays; i++) {
    const [x, wx] = warp(i) as [number, number], [y, wy] = warp(j) as [number, number];
    const o = [0, 1, 2].map(c => u[c]! * x + v[c]! * y - axis[c]! * 3 * H);
    const w = walkHii(g, o, axis, 0, 1e9, () => px, accuracy);
    for (const p of w.pieces) sum += p.glow * wx * wy;
    if (w.knots) { knots += w.knots; hit++; }
  }
  return { light: sum, knots: knots / hit };
}
const share = (m: FrontMap) => m.absorbed.reduce((s, a, i) => s + a * m.solid[i]!, 0);

describe('front map', () => {
  it('follows the Spitzer expansion law in even gas', () => {
    const q = 1e49, n0 = 300;
    for (const age of [0.1, 0.3, 1]) {
      // Warm gas alone, as Spitzer has it; the light and wind of the stars push the front a little further.
      const m = buildFrontMap({ q, ageMyr: age, rMax: 40, force: 0 }, () => n0, 4, 4000, 0.005);
      const pushed = buildFrontMap({ q, ageMyr: age, rMax: 40 }, () => n0, 4, 4000, 0.005);
      expect(pushed.meanR).toBeGreaterThan(m.meanR); expect(pushed.meanR).toBeLessThan(1.2 * m.meanR);
      const Rs = Math.cbrt(3 * m.qH / (4 * Math.PI * ALPHA_B * n0 * n0)) / PC_CM;
      const spitzer = Rs * (1 + 7 * C_II * age * MYR_S / PC_CM / (4 * Rs)) ** (4 / 7);
      expect(m.meanR / spitzer).toBeGreaterThan(0.99);
      expect(m.meanR / spitzer).toBeLessThan(1.01);
      expect(share(m)).toBeCloseTo(1, 6);
    }
  });
  it('stops at the Strömgren radius in thin even gas and leaks past a cloud edge', () => {
    // Thin gas: the front flashes out until the photons are used up.
    const m = buildFrontMap({ q: 1e49, ageMyr: 0.05, rMax: 400 }, () => 1, 4, 4000, 0.02);
    expect(m.meanR / (Math.cbrt(3 * m.qH / (4 * Math.PI * ALPHA_B)) / PC_CM)).toBeCloseTo(1, 1);
    // Half the sky open: a wall one way, a vent the other.
    const b = buildFrontMap({ q: 1e49, ageMyr: 0.5, rMax: 30 }, (d, r) => r * d[2] > 1 ? 0.05 : 1500, 32, 200);
    const vent = b.absorbed.filter((_, i) => octDecode((i % 32 + 0.5) / 32, (Math.floor(i / 32) + 0.5) / 32)[2] > 0.7);
    expect(Math.max(...vent)).toBeLessThan(0.5);
    expect(share(b)).toBeLessThan(0.95);
  });
  it('moves outward as the cluster ages, slowly except across gas thin enough to flash through', () => {
    const gas = lumpy(800, 1.4), grown: number[] = [];
    let last: FrontMap | null = null;
    for (let age = 0.3; age < 0.5; age += 0.02) {
      const m = buildFrontMap({ q: 1e49, ageMyr: age, rMax: 25 }, gas, 16, 160);
      if (last) for (let t = 0; t < 256; t++) if (m.closed[t] && last.closed[t]) grown.push(m.R[t]! / last.R[t]!);
      last = m;
    }
    grown.sort((a, b) => a - b);
    expect(grown[0]).toBeGreaterThan(0.99);
    expect(grown[Math.floor(0.99 * grown.length)]).toBeLessThan(1.2);
  });
  it('keeps the swept mass and conserves the profile integrals', () => {
    const n0 = 500, m = buildFrontMap({ q: 1e49, ageMyr: 0.5, rMax: 30 }, () => n0, 8, 2000);
    for (let t = 0; t < 64; t++) {
      const R = m.R[t]!, all = n0 * R / 3 * PC_CM, gas = ionisedDensity(m.qH, R) * R / 3 * (1 - m.w[t]! ** 3) * PC_CM;
      expect((m.swept[t]! + gas) / all).toBeCloseTo(1, 2);
    }
    for (const K of [-8, -0.31, -0.29, 0, 0.29, 0.31, 4, 60]) for (const w of [0, 0.5]) {
      let s = 0; const N = 40000;
      for (let i = 0; i < N; i++) { const x = w + (1 - w) * (i + 0.5) / N; s += Math.exp(-K * (1 - x)) * x * x * (1 - w) / N; }
      expect(shellVolume(K, w) / s).toBeCloseTo(1, 4);
    }
    expect(solveMean(0.75)).toBeCloseTo(0, 1);
  });
  it('wraps the octahedral edges onto neighbouring directions', () => {
    for (let i = 0; i < 16; i++) for (const [a, b] of [[-1, i], [16, i], [i, -1], [i, 16]] as const) {
      const inside = octDecode((Math.min(Math.max(a, 0), 15) + 0.5) / 16, (Math.min(Math.max(b, 0), 15) + 0.5) / 16);
      const [p, q] = octWrap(a, b, 16), d = octDecode((p + 0.5) / 16, (q + 0.5) / 16);
      expect(inside[0] * d[0] + inside[1] * d[1] + inside[2] * d[2]).toBeGreaterThan(0.95);
      const [u, v] = octEncode(d);
      expect(u * 16 - 0.5).toBeCloseTo(p, 4); expect(v * 16 - 0.5).toBeCloseTo(q, 4);
    }
  });
});

describe('ionising light, dust share and wind', () => {
  it('returns the steady-state photon rate per unit star formation', () => {
    let s = 0;
    for (let t = 0.005; t < 30; t += 0.01) s += clusterQ(1, t) * 1e4;
    expect(s / Q_PER_SFR).toBeCloseTo(1, 2);
    expect(clusterQ(1000, 0)).toBe(0);
  });
  it('gives Draine 2011 shares for Orion and NGC 604', () => {
    expect(ionisedShare(9.2e48, 6e3)).toBeCloseTo(0.44, 1);
    expect(ionisedShare(1e47, 10)).toBeGreaterThan(0.8);
  });
  it('keeps the Rosette hollow near 6 pc and the Orion veil near 2.7 pc, with no step in age', () => {
    const rosette = windRadius(1.2e50, 100, 13, 2), veil = windRadius(9.2e48, 1500, 200, 0.2);
    expect(rosette).toBeGreaterThan(3); expect(rosette).toBeLessThan(8);
    expect(veil).toBeGreaterThan(1.3); expect(veil).toBeLessThan(3.5);
    for (let t = 0.05; t < 4; t += 0.01) {
      expect(Math.abs(windRadius(1e50, 300, 30, t + 0.01) / windRadius(1e50, 300, 30, t) - 1)).toBeLessThan(0.15);
    }
  });
});

describe('light out equals ionising light used', () => {
  const m = buildFrontMap({ q: 1e49, ageMyr: 0.5, rMax: 25 }, lumpy(1500, 1.4), 64, 64);
  const map = packFrontMap(m), used = share(m) * m.qH;
  it.each([0.02, 0.3, 1, 3])('within 7 percent with pixels %f pc wide (radius 3.4 pc)', px => {
    const e = emitted({ map }, px);
    expect(e.light / used).toBeGreaterThan(0.93);
    expect(e.light / used).toBeLessThan(1.03);
  });
  it('for a strongly two-sided nebula', () => {
    // Dense waist, thin poles: an hourglass (10 to 1 before neighbouring directions share their fronts).
    const b = buildFrontMap({ q: 1e48, ageMyr: 0.1, rMax: 8 }, (d, r) => 2e5 * Math.exp(-9 * d[2] * d[2]) / (1 + r * r), 64, 96);
    const lo = Math.min(...b.R), hi = Math.max(...b.R);
    const e = emitted({ map: packFrontMap(b) }, 0.02, 160, 1, 6);
    expect(hi / lo).toBeGreaterThan(4);
    expect(Math.abs(e.light / (share(b) * b.qH) - 1)).toBeLessThan(0.03);
  });
});
