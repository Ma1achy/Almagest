import { describe, expect, it } from 'vitest';
import { craftDensity, craftGas, hasCrafted, pieceHydrogen, sweptGas, CRAFT_PIECES, CRAFT_SEGMENTS, type CraftSample, type CraftSite } from '../../../../../../src/makers/galaxy/physics/nebular/crafted/index';
import { buildCraftMap, craftRay, lightWithin, refill } from '../../../../../../src/makers/galaxy/physics/nebular/crafted/front';
import { buildFrontMap, octDecode } from '../../../../../../src/makers/galaxy/physics/nebular/front';
import { readTile, stirTile } from '../../../../../../src/makers/galaxy/physics/nebular/stir';
import { youngAt, youngBodies, youngRay, youngUnit, YoungKind } from '../../../../../../src/makers/galaxy/physics/nebular/young';

const tile = stirTile(1.33), read = (u: readonly number[]) => readTile(tile, u);
/** Lumpy gas: a few waves in log density. */
const gas = (d: readonly number[], r: number) => 300 * Math.exp(0.8 * [0, 1, 2].reduce((s, a) => s + Math.sin(r * d[a]! * (0.7 + 0.4 * a) + a) + 0.5 * Math.sin(2.3 * r * d[a]! + r * d[(a + 1) % 3]!), 0) - 0.6);
const map = buildFrontMap({ q: 5e49, ageMyr: 0.8, rMax: 30 }, gas, 48, 64);
const site = (key: number): CraftSite => ({ seed: 1719, key, ageMyr: 0.8, meanR: map.meanR, front: () => map.meanR, swept: sweptGas(map) });

describe('crafted gas', () => {
  it('gives the same pieces for the same seed and others for another', () => {
    const a = craftGas(site(7));
    expect(craftGas(site(7))).toEqual(a);
    expect(craftGas(site(8))).not.toEqual(a);
    expect(craftGas({ ...site(7), seed: 3 })).not.toEqual(a);
    const n = Array.from({ length: 4000 }, (_, k) => hasCrafted(5, k, 1)).filter(Boolean).length / 4000;
    expect(n).toBeGreaterThan(0.55); expect(n).toBeLessThan(0.65);
  });
  it('stays inside the tables and takes no more than a third of the swept gas', () => {
    const outlines = new Set<string>();
    for (let k = 0; k < 60; k++) {
      const g = craftGas(site(k));
      expect(g.pieces.length).toBeLessThanOrEqual(CRAFT_PIECES);
      expect(g.pieces.reduce((a, p) => a + p.segments.length, 0)).toBeLessThanOrEqual(CRAFT_SEGMENTS);
      expect(g.share).toBeLessThanOrEqual(0.3501);
      for (const p of g.pieces) {
        for (const s of p.segments) for (const x of [...s.a, ...s.b, s.ra, s.rb, s.na, s.nb]) expect(Number.isFinite(x)).toBe(true);
        outlines.add(p.phase.map(x => x.toFixed(4)).join());
      }
    }
    // Every piece has its own place in the turbulence: none is a copy.
    expect(outlines.size).toBe(Array.from({ length: 60 }, (_, k) => craftGas(site(k)).pieces.length).reduce((a, b) => a + b));
  });
  it('holds the gas it says it took, folds and roughness included', () => {
    const out: CraftSample = { n: 0, radius: 1, gap: 0 };
    let sum = 0, said = 0;
    for (let k = 0; k < 8; k++) for (const p of craftGas(site(k)).pieces.filter(q => q.kind === 'pillar').slice(0, 2)) {
      const one = { pieces: [p], hydrogen: 0, share: 0 }, N = 44, h = 2 * p.reach / N;
      for (let i = 0; i < N ** 3; i++) {
        const q = [i % N, Math.floor(i / N) % N, Math.floor(i / N / N)].map((x, a) => p.centre[a]! + (x + 0.5) * h - p.reach);
        sum += craftDensity(one, read, q, 0, out).n * h ** 3;
      }
      said += pieceHydrogen(p);
    }
    expect(sum / said).toBeGreaterThan(0.9); expect(sum / said).toBeLessThan(1.1);
  });
});

describe('second pair of distances', () => {
  const g = craftGas(site(3)), m = buildCraftMap(map, g, read);
  it('lies in order and only where there is a piece', () => {
    let covered = 0;
    for (let t = 0; t < m.n * m.n; t++) {
      const c = m.data[4 * t + 3]!;
      expect(c).toBeGreaterThanOrEqual(0); expect(c).toBeLessThan(1.0001);
      if (c < 1e-3) continue;
      covered++;
      expect(m.data[4 * t + 1]! / c).toBeGreaterThanOrEqual(m.data[4 * t]! / c - 1e-4);
    }
    expect(covered).toBeGreaterThan(10); expect(covered).toBeLessThan(0.5 * m.n * m.n);
  });
  it('lets light through where nothing stands, and stops it on dense gas', () => {
    const ball = (n: number) => ({ pieces: [{ kind: 'globule' as const, centre: [3, 0, 0] as [number, number, number], reach: 1, period: 5, fold: 0, rough: 0, phase: [0, 0, 0] as [number, number, number],
      segments: [{ a: [3, 0, 0] as [number, number, number], b: [3.01, 0, 0] as [number, number, number], ra: 0.4, rb: 0.4, na: n, nb: n }] }], hydrogen: 0, share: 0 });
    const out = new Float64Array(4);
    craftRay(ball(2e4), read, [1, 0, 0], 0.01, 6, 100, 6, [0], out);
    expect(out[3]).toBe(1);
    expect(out[0]).toBeGreaterThan(2.3); expect(out[0]).toBeLessThan(3);
    expect(out[1]).toBeGreaterThan(3.2); expect(out[1]).toBeLessThan(3.8);
    craftRay(ball(2e4), read, [0, 1, 0], 0.01, 6, 100, 6, [0], out); expect(out[3]).toBe(0);
    craftRay(ball(120), read, [1, 0, 0], 0.01, 6, 100, 6, [0], out); expect(out[3]).toBe(0);
  });
  it('sends out as much light as the plain map', () => {
    // Light of each direction: cavity up to a, skin, and what comes back behind, against the plain map's.
    let plain = 0, with2 = 0;
    for (let t = 0; t < m.n * m.n; t++) {
      const c = m.data[4 * t + 3]!, used = map.absorbed[t]!, solid = map.solid[t]!, K = map.K[t]!, w = map.w[t]!, R = map.R[t]!;
      plain += solid * used;
      if (c < 1e-3) { with2 += solid * used; continue; }
      const [a, b, rho] = [0, 1, 2].map(i => map.meanR * Math.exp(m.data[4 * t + i]! / c)) as [number, number, number], before = used * lightWithin(K, w, a / R);
      // Photons the cavity of an open side would have lost now end on the piece: that much more is honest.
      const skin = a < R ? 1 - before : 0;
      with2 += solid * ((1 - c) * used + c * (before + skin + used * (1 - lightWithin(K, w, b / R)) * refill(a, b, rho, R)));
      plain += solid * c * (a < R ? 1 - used : 0);
    }
    expect(with2 * m.balance / plain).toBeGreaterThan(0.99); expect(with2 * m.balance / plain).toBeLessThan(1.01);
  });
  it('covers the same sky at any useful map size', () => {
    const half = buildCraftMap(map, g, read, 96), full = buildCraftMap(map, g, read, 192), mean = (d: Float32Array) => d.reduce((s, x, i) => s + (i % 4 === 3 ? x : 0), 0) / (d.length / 4);
    expect(mean(half.data) / mean(full.data)).toBeGreaterThan(0.85); expect(mean(half.data) / mean(full.data)).toBeLessThan(1.15);
  });
});

describe('small bodies round young stars', () => {
  const s = { seed: 1719, key: 11, ageMyr: 0.6, massMsun: 3000, meanR: 6, qH: 5, front: () => 6, craft: null };
  it('repeat with their seed and catch little of the light', () => {
    const a = youngBodies(s);
    expect(youngBodies(s)).toEqual(a);
    expect(a.bodies.length).toBeGreaterThan(5);
    expect(a.caught).toBeLessThan(0.04);
    const lines = a.bodies.filter(b => b.kind !== YoungKind.JET).reduce((t, b) => t + b.light, 0);
    expect(lines / (a.caught * s.qH)).toBeCloseTo(1, 6);
  });
  it('send out their own light, seen from any side', () => {
    const out = new Float64Array(3), axis: [number, number, number] = [0.6, 0, 0.8];
    for (const [kind, shape, half, n] of [[YoungKind.TEARDROP, 4, 5, 220], [YoungKind.BUBBLE, 0.6, 1.4, 120], [YoungKind.JET, 0.02, 1.1, 560]] as const) for (const v of [[0, 1, 0], [0.28, 0.96, 0]]) {
      const b = { kind, at: [0, 0, 0] as [number, number, number], size: 1, axis, light: 1, seed: 0.37, shape };
      const r = [v[1]!, -v[0]!, 0], u = [0, 0, 1];
      let sum = 0;
      const h = 2 * half / n;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const x = (i + 0.5) * h - half, y = (j + 0.5) * h - half, t = youngRay(b, r.map((c, a) => c * x + u[a]! * y), v, 1e-6, ((i * 7 + j * 13) % 17 + 0.5) / 17, out);
        if (t === t) sum += (out[0]! + out[1]!) * h * h;
      }
      // The teardrop's disc hides a little of what lies behind it.
      expect(sum, `kind ${kind}`).toBeGreaterThan(kind === YoungKind.TEARDROP ? 0.8 : 0.9); expect(sum, `kind ${kind}`).toBeLessThan(1.08);
    }
  });
  it('keep a finite shape everywhere', () => {
    const o = new Float64Array(3);
    for (const kind of [0, 1, 2]) {
      expect(youngUnit(kind, 0.2, kind === 1 ? 0.02 : 1, 24)).toBeGreaterThan(0);
      for (let i = 0; i < 2000; i++) { const d = octDecode((i * 0.618) % 1, (i * 0.755) % 1), r = 2 * ((i * 0.313) % 1); youngAt(kind, 0.7, kind === 0 ? 4 : 0.02, d[0] * r, d[1] * r, d[2] * r, o); expect(o.every(x => Number.isFinite(x) && x >= 0)).toBe(true); }
    }
  });
});
