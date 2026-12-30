import { describe, expect, it } from 'vitest';
import { childOf, draw } from '../../../../../src/core/random/chain';
import { direction } from '../../../../../src/core/math/geometry/cube';
import type { Vector3 } from '../../../../../src/core/physics/light/sunlight';
import {
  boundsOf, explainForm, formOf, longOver, reach, waysRound,
  type SmallBody, type Sort,
} from '../../../../../src/makers/cosmos/small-bodies/form';
import { pullForSmall, pullOf, slopeAgainstPull, surfaceNormal } from '../../../../../src/makers/cosmos/small-bodies/pull';
import { shortestDay } from '../../../../../src/universe/systems/record';
import { STUFF, stuffOf } from '../../../../../src/makers/cosmos/small-bodies/substance';
import { stuffById } from '../../../../../src/core/physics/matter/substances/face';

const G = 6.6743e-11;
const dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: Vector3) => Math.hypot(a[0], a[1], a[2]);

const makeBody = (i: number, radiusM: number, hours: number, o: Partial<SmallBody> = {}): SmallBody => ({
  seed: childOf(5, 'world', i),
  radiusM,
  massKg: (4 / 3) * Math.PI * radiusM ** 3 * (o.icy ? 500 : 2300),
  dayS: 3600 * hours,
  ageGyr: 4,
  from: 'belt',
  icy: false,
  ...o,
});

const many = (f: (i: number) => SmallBody, n = 120) => Array.from({ length: n }, (_, i) => f(i));
const countSorts = (all: SmallBody[]) => all.reduce((acc, b) => {
  const s = formOf(b).sort;
  acc[s] = (acc[s] ?? 0) + 1;
  return acc;
}, {} as Partial<Record<Sort, number>>);

describe('small-body shapes from causes', () => {
  it('places the rubble-pile spin barrier at 2.2 h for rock and 4.7 h for porous ice', () => {
    expect(shortestDay((4 / 3) * Math.PI * 2250, 1) / 3600).toBeCloseTo(2.2, 2);
    expect(shortestDay((4 / 3) * Math.PI * 500, 1) / 3600).toBeCloseTo(4.67, 2);
  });

  it('produces splinters, heaps, tops, two lobes and round bodies from size, strength, spin and origin', () => {
    const small = countSorts(many(i => makeBody(i, 40, 0.5)));
    const belt = countSorts(many(i => makeBody(i, 5000, 9)));
    const fast = countSorts(many(i => makeBody(i, 800, 3.2)));
    const comet = countSorts(many(i => makeBody(i, 2500, 13, { icy: true, from: 'comet' })));
    const great = countSorts(many(i => makeBody(i, 4e5, 9)));
    const large = countSorts(many(i => makeBody(i, 9e4, 9)));

    expect(small).toEqual({ 'one piece': 120 });
    expect(great).toEqual({ round: 120 });
    expect(Math.abs((comet['two lobes'] ?? 0) / 120 - 0.5)).toBeLessThan(0.14);
    expect(large['two lobes'] ?? 0).toBeLessThan(4);
    expect((belt['two lobes'] ?? 0) / 120).toBeLessThan(0.25);
    expect(belt.top).toBeUndefined();
    expect((fast.top ?? 0) / 120).toBeGreaterThan(0.55);

    const weakRock = makeBody(7, 130, 5, { strengthPa: 1e4 });
    const ironSplinter = makeBody(7, 130, 5, { strengthPa: STUFF.X.strengthPa });
    expect(formOf(weakRock).sort).not.toBe('one piece');
    expect(formOf(ironSplinter).sort).toBe('one piece');
    expect(explainForm(ironSplinter).summary).toContain('Solid fragment');
  });

  it('conserves volume, stays deterministic in any order, and never sheds material under spin', () => {
    const dirs = waysRound(1000);
    const bodies = [
      ...many(i => makeBody(i, 3000, 4 + 16 * draw(i, 'test.day')), 8),
      ...many(i => makeBody(i, 2000, 12, { icy: true, from: 'comet' }), 8),
      ...many(i => makeBody(i, 30, 1), 4),
    ];
    for (const b of bodies) {
      const f = formOf(b);
      const r = dirs.map(d => reach(f, d));
      expect(Math.abs(r.reduce((a, x) => a + x ** 3 / dirs.length, 0) - 1), f.sort).toBeLessThan(0.02);
      expect(formOf(b)).toEqual(f);
      expect(Math.min(...r)).toBeGreaterThan(0.1);
      expect(Math.max(...r)).toBeLessThan(3.2);
      const bnd = boundsOf(f, b.radiusM);
      expect(bnd.minRadiusM).toBeGreaterThan(0);
      expect(bnd.maxRadiusM).toBeGreaterThanOrEqual(bnd.minRadiusM);
    }

    const checkDirs = waysRound(120);
    let lost = 0, total = 0;
    for (const b of [
      ...many(i => makeBody(i, 3000, 2.5 + 8 * draw(i, 'test.spin')), 5),
      ...many(i => makeBody(i, 2000, 6 + 10 * draw(i, 'test.spin'), { icy: true, from: 'comet' }), 5),
    ]) {
      const f = formOf(b);
      const g = pullForSmall(b, f);
      for (const d of checkDirs) {
        total++;
        if (dot(g.at(d), d) > 0) lost++;
      }
    }
    expect(lost / total).toBeLessThan(0.005);
  });

  it('assigns mineral classes by heliocentric temperature and origin', () => {
    const warm = makeBody(1, 2000, 8, { from: 'belt', icy: false });
    const cold = makeBody(1, 2000, 8, { from: 'comet', icy: true });
    const icyMoon = makeBody(1, 5000, 20, { from: 'moon', icy: true });
    expect(['S', 'C', 'X', 'V', 'E', 'A']).toContain(stuffOf(warm, 240));
    expect(stuffOf(cold, 80)).toBe('D');
    expect(stuffOf(icyMoon, 90)).toBe('I');
    expect(STUFF[stuffOf(icyMoon, 90)].albedo).toBeGreaterThan(0.5);
    const kgM3 = (id: string) => { const s = stuffById(id); if (!s.ok) throw new Error(s.error.id); return s.value.density.value; };
    expect(STUFF.S.densityKgM3).toBe(kgM3('ordinary chondrite'));
    expect(STUFF.C.densityKgM3).toBe(kgM3('carbonaceous chondrite'));
    expect(STUFF.X.densityKgM3).toBe(kgM3('metallic regolith'));
    expect(STUFF.V.densityKgM3).toBe(kgM3('vestoid basalt'));
    expect(STUFF.E.densityKgM3).toBe(kgM3('enstatite achondrite'));
    expect(STUFF.D.densityKgM3).toBe(kgM3('comet ice-dust'));
    expect(STUFF.A.densityKgM3).toBe(kgM3('olivine achondrite'));
  });
});

describe('polyhedron gravity and slopes against gravity', () => {
  const BALLS = [
    { at: [-620, 50, 0] as Vector3, r: 720 },
    { at: [480, -30, 40] as Vector3, r: 560 },
  ];
  const farTwoLobes = (d: Vector3) => Math.max(...BALLS.map(q => {
    const b = dot(q.at, d);
    return b + Math.sqrt(b * b - dot(q.at, q.at) + q.r * q.r);
  }));

  it('matches analytical gravity on a sphere', () => {
    const m = 1e12;
    const f = pullOf(() => 1000, m);
    expect(len(f.middle)).toBeLessThan(1e-6);
    for (const d of waysRound(60)) {
      const g = f.at(d);
      expect(len(g) / (G * m / 1e6)).toBeGreaterThan(0.97);
      expect(len(g) / (G * m / 1e6)).toBeLessThan(1.03);
      expect(-dot(g, d) / len(g)).toBeGreaterThan(0.9995);
    }
    // Exterior point at 3 radii falls off as 1/r^2.
    const gFar = f.atPoint([3000, 0, 0]);
    expect(len(gFar) / (G * m / 9e6)).toBeGreaterThan(0.97);
    expect(len(gFar) / (G * m / 9e6)).toBeLessThan(1.03);
  });

  it('matches a plain sum over point masses inside two overlapping lobes, plus centrifugal spin', () => {
    let s = 11;
    const u = () => (s = (s * 48271) % 2147483647) / 2147483647;
    const randDir = (): Vector3 => {
      const z = 2 * u() - 1, a = 2 * Math.PI * u(), r = Math.sqrt(1 - z * z);
      return [r * Math.cos(a), r * Math.sin(a), z];
    };

    const m = 2e12;
    const f = pullOf(farTwoLobes, m);
    const inside: Vector3[] = [];
    const box = 2500 * 1600 * 1600;
    let tried = 0;
    while (inside.length < 40000) {
      tried++;
      const p: Vector3 = [-1400 + 2500 * u(), -800 + 1600 * u(), -800 + 1600 * u()];
      if (BALLS.some(q => Math.hypot(p[0] - q.at[0], p[1] - q.at[1], p[2] - q.at[2]) < q.r)) inside.push(p);
    }

    const mean: Vector3 = [0, 0, 0];
    for (const p of inside) { mean[0] += p[0] / inside.length; mean[1] += p[1] / inside.length; mean[2] += p[2] / inside.length; }
    for (let i = 0; i < 3; i++) expect(Math.abs(mean[i]! - f.middle[i]!)).toBeLessThan(18);

    const both = inside.filter(p => BALLS.every(q => Math.hypot(p[0] - q.at[0], p[1] - q.at[1], p[2] - q.at[2]) < q.r));
    const grain = m / inside.length;
    const dense = m / (box * inside.length / tried);
    expect(both.length).toBeGreaterThan(200);

    const errors: number[] = [];
    const tiltsDeg: number[] = [];
    for (let i = 0; i < 32; i++) {
      const d = randDir();
      const p: Vector3 = [d[0] * farTwoLobes(d) * 1.001, d[1] * farTwoLobes(d) * 1.001, d[2] * farTwoLobes(d) * 1.001];
      const gSum: Vector3 = [0, 0, 0];
      const addMass = (at: Vector3, kg: number, soft = 0) => {
        const vx = at[0] - p[0], vy = at[1] - p[1], vz = at[2] - p[2];
        const inv = (vx * vx + vy * vy + vz * vz + soft) ** -1.5;
        gSum[0] += G * kg * vx * inv;
        gSum[1] += G * kg * vy * inv;
        gSum[2] += G * kg * vz * inv;
      };
      for (const q of BALLS) addMass(q.at, dense * (4 / 3) * Math.PI * q.r ** 3);
      for (const q of both) addMass(q, -grain, 400);

      const gPoly = f.at(d);
      const err = Math.hypot(gPoly[0] - gSum[0], gPoly[1] - gSum[1], gPoly[2] - gSum[2]) / len(gSum);
      errors.push(err);
      const slope = slopeAgainstPull(farTwoLobes, f, d);
      tiltsDeg.push(slope.tiltRad * 180 / Math.PI);
      expect(len(slope.up)).toBeCloseTo(1, 9);
      expect(len(slope.normal)).toBeCloseTo(1, 9);
      expect(Number.isFinite(slope.slopeRad)).toBe(true);
    }
    errors.sort((a, b) => a - b);
    expect(errors[16]!).toBeLessThan(0.05);
    expect(errors[31]!).toBeLessThan(0.16);
    expect(Math.max(...tiltsDeg)).toBeGreaterThan(15);

    // Centrifugal acceleration at the tip of the long axis equals omega^2 * r.
    const end: Vector3 = [-1, 0, 0];
    const still = f.at(end);
    const turned = pullOf(farTwoLobes, m, 4 * 3600).at(end);
    const w = 2 * Math.PI / (4 * 3600);
    expect(Math.abs((still[0] - turned[0]) / (w * w * (farTwoLobes(end) + f.middle[0])) - 1)).toBeLessThan(0.02);
  });

  it('has zero seam across all 6 cube faces for reach, normal, and pull', () => {
    let comet: SmallBody | null = null;
    for (let i = 0; i < 40; i++) {
      const candidate = makeBody(i, 2200, 14, { icy: true, from: 'comet' });
      if (formOf(candidate).sort === 'two lobes') { comet = candidate; break; }
    }
    expect(comet).not.toBeNull();
    const form = formOf(comet!);
    const far = (d: Vector3) => comet!.radiusM * reach(form, d);
    const pull = pullForSmall(comet!, form);
    expect(longOver(form)).toBeGreaterThan(1.3);

    // Sample pairs of directions 1e-4 radians apart straddling all 4 edges of every cube face.
    const eps = 1e-4;
    for (let face = 0; face < 6; face++) {
      for (const t of [-0.7, -0.2, 0.25, 0.75]) {
        for (const [u, v] of [[1 - eps, t], [-1 + eps, t], [t, 1 - eps], [t, -1 + eps]] as const) {
          const dIn = direction(face, u, v);
          const dEdge = direction(face, Math.abs(u) > 0.9 ? Math.sign(u) : u, Math.abs(v) > 0.9 ? Math.sign(v) : v);
          const dOut: Vector3 = [2 * dEdge[0] - dIn[0], 2 * dEdge[1] - dIn[1], 2 * dEdge[2] - dIn[2]];
          const lOut = len(dOut);
          const dAcross: Vector3 = [dOut[0] / lOut, dOut[1] / lOut, dOut[2] / lOut];

          const dr = Math.abs(far(dIn) - far(dAcross)) / comet!.radiusM;
          expect(dr).toBeLessThan(2e-3);

          const gIn = pull.at(dIn);
          const gAcross = pull.at(dAcross);
          const dg = Math.hypot(gIn[0] - gAcross[0], gIn[1] - gAcross[1], gIn[2] - gAcross[2]) / Math.max(len(gIn), 1e-9);
          expect(dg).toBeLessThan(0.01);

          const nIn = surfaceNormal(far, dIn);
          const nAcross = surfaceNormal(far, dAcross);
          expect(dot(nIn, nAcross)).toBeGreaterThan(0.99);
        }
      }
    }
  });
});
