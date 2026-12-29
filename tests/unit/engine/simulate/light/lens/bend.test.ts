import { valueOf } from '../../../../names/value';
import { describe, expect, it } from 'vitest';
import { bentTo, cheapSweep, exactWithin, gravityRadius, Lenses, SHARE, sweep, type Mass, type Vector3 } from '../../../../../../src/engine/simulate/light/lens/bend';
import { criticalImpactM, schwarzschild, shadowAngle } from '../../../../../../src/engine/simulate/light/lens/mass/compact';
import { sis } from '../../../../../../src/engine/simulate/light/lens/mass/fields';
import { paths } from '../../../../../../src/engine/simulate/light/lens/path/paths';
import { local, sisEinstein } from '../../../../../../src/engine/simulate/light/lens/mass/planes';
import { RayTable } from '../../../../../../src/engine/simulate/light/lens/mass/table';
import { gravityRadius as bodyGravityRadius } from '../../../../../../src/universe/systems/stars/hole';

const SUN = 1.98847e30,
  KPC = 3.0856775814913673e19,
  PIXEL = 4e-4,
  at = (x: number, y: number, far: number): Vector3 => [Math.tan(x) * far, Math.tan(y) * far, -far],
  off = (a: Vector3, b: Vector3) => Math.hypot(...a.map((v, i) => v / Math.hypot(...a) - b[i]! / Math.hypot(...b)));
const point = (kg: number, far: number, kind: 'none' | 'hole' = 'none'): Mass => ({ id: 'm', at: [0, 0, -far], kg, metric: { kind } });
describe('one lensing', () => {
  it('uses the same gravitational radius as the compact body itself', () => {
    expect(gravityRadius).toBe(bodyGravityRadius);
  });
  it('leaves everything as it was where nothing has mass', () => {
    const none = valueOf(Lenses.create([], PIXEL)), d: Vector3 = [.1, .2, -1];
    expect(valueOf(none.bend(d))).toEqual({ to: d, gain: 1, by: 'straight' });
    expect(valueOf(none.bend(d)).to).toBe(d);
    const [only, ...more] = valueOf(none.images(at(.01, 0, 1e20)));
    expect(more).toHaveLength(0);
    expect(only!.gain).toBe(1);
    expect(only!.later).toBe(0);
    expect(off(only!.at, at(.01, 0, 1e20))).toBeLessThan(1e-12);
  });
  it('bends by the textbook angle where the field is weak: 4 GM/c^2 over the distance passed at, 1.75 arcseconds at the edge of the Sun', () => {
    const far = 1e4 * 1.496e11,
      R = 6.957e8,
      d: Vector3 = [R / far, 0, -1],
      { to } = valueOf(valueOf(Lenses.create([point(SUN, far)], 1e-9)).bend(d));
    expect(off(to!, d) * 206264.806).toBeCloseTo(1.75, 2);
    for (const b of [1e3, 1e4, 1e5]) {
      const r = 1e8, turn = Math.asin(b / r), bend = sweep(r, turn)! - (Math.PI - turn);
      expect(bend * b / 4 - 1).toBeLessThan(3.1 / b);
      expect(bend * b / 4 - 1).toBeGreaterThan(2.8 / b);
    }
  });
  it('has the exact ray right: the table, the scattering from far away and the shadow agree with the path worked out here', () => {
    for (const b of [5.3, 6, 10, 50]) {
      const r = 1e7, turn = Math.asin(b / r * Math.sqrt(1 - 2 / r));
      expect(sweep(r, turn)! - Math.PI + turn).toBeCloseTo((schwarzschild(b) as { angle: number }).angle, 5);
    }
    for (const r of [8, 75, 1000]) {
      const t = new RayTable(Float32Array.from(paths(r, 256, 128).all), r);
      for (const turn of [1.02 * shadowAngle(r), .3 + shadowAngle(r), 1.2, 2, 3]) expect(t.round(turn)!, `${r} ${turn}`).toBeCloseTo(sweep(r, turn)!, 3);
      expect(sweep(r, .999 * shadowAngle(r))).toBeNull();
      expect(sweep(r, 1.001 * shadowAngle(r))).not.toBeNull();
    }
    expect(criticalImpactM).toBeCloseTo(5.19615, 5);
  });
  it('gives the same answer by the exact and the cheap way where they change over, to the share of a pixel that is set', () => {
    for (const pixel of [4e-4, 5e-6]) for (const r of [400, 1e3, 1e4, 1e6]) {
      const b = exactWithin(pixel); let most = 0;
      for (let i = 0; i <= 200; i++) {
        const turn = Math.asin(Math.min(1, b / r)) + (Math.PI - 2 * Math.asin(Math.min(1, b / r))) * i / 200;
        if (r * Math.sin(turn) >= .999 * b) most = Math.max(most, Math.abs(sweep(r, turn)! - cheapSweep(r, turn)));
      }
      expect(most / pixel, `${pixel} ${r}`).toBeLessThanOrEqual(1.05 * SHARE);
    }
    const g = gravityRadius(SUN),
      r = 1e5,
      hole = valueOf(Lenses.create([point(SUN, r * g, 'hole')], PIXEL)),
      turn = (b: number) => Math.asin(b / r),
      dir = (t: number): Vector3 => [Math.sin(t), 0, -Math.cos(t)],
      b = exactWithin(PIXEL),
      a = valueOf(hole.bend(dir(turn(.9999 * b)))),
      c = valueOf(hole.bend(dir(turn(1.0001 * b))));
    expect(a.by).toBe('exact');
    expect(c.by).toBe('cheap');
    expect(off(a.to!, c.to!)).toBeLessThan(1.05 * SHARE * PIXEL + turn(3e-4 * b));
    expect(a.gain / c.gain).toBeCloseTo(1, 1);
    expect(4 / (r * Math.sin(Math.min(bentTo(r, PIXEL), 1)))).toBeLessThan(1.3 * PIXEL);
  });
  it('shows two images of a thing behind a point mass and a ring round it, with the light and the delay that belong to them', () => {
    const M = 1e12 * SUN, far = 1e6 * KPC, D = 2e6 * KPC, ring = Math.sqrt(4 * gravityRadius(M) * (D - far) / (far * D)), lens = valueOf(Lenses.create([point(M, far)], ring / 100));
    for (const u of [.2, .5, 1, 2]) {
      const q = Math.sqrt(u * u + 4), [a, b, ...more] = valueOf(lens.images(at(u * ring, 0, D))); expect(more).toHaveLength(0);
      expect(Math.atan2(a!.at[0], -a!.at[2]) / ring, `${u}`).toBeCloseTo((u + q) / 2, 4); expect(Math.atan2(b!.at[0], -b!.at[2]) / ring).toBeCloseTo((u - q) / 2, 4);
      expect(a!.gain + b!.gain).toBeCloseTo((u * u + 2) / (u * q), 2); expect(a!.gain - b!.gain).toBeCloseTo(1, 2);
      expect(b!.later! / (4 * gravityRadius(M) / 299792458)).toBeCloseTo(u * q / 2 + Math.log((q + u) / (q - u)), 3); expect(a!.later).toBe(0);
    }
    const land = (t: number) => { const d = valueOf(lens.from([Math.sin(t), 0, -Math.cos(t)]))!; return d; }; expect(land(ring)[0]).toBeLessThan(0);
  });
  it('keeps a source its light: the sky its images cover is what the gains add up to', () => {
    const M = 1e12 * SUN,
      far = 1e6 * KPC,
      D = 2e6 * KPC,
      ring = Math.sqrt(4 * gravityRadius(M) * (D - far) / (far * D)),
      lens = valueOf(Lenses.create([point(M, far)], ring / 100)),
      u = .8,
      size = .12,
      n = 700,
      wide = 2.2;
    let hits = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = (2 * (i + .5) / n - 1) * wide, y = (2 * (j + .5) / n - 1) * wide, r2 = x * x + y * y, X = x - x / r2, Y = y - y / r2;
      if ((X - u) ** 2 + Y * Y < size * size) hits++;
    }
    let sum = 0,
      all = 0;
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      const x = i / 3.5 * size, y = j / 3.5 * size;
      if (x * x + y * y > size * size) continue;
      all++;
      sum += valueOf(lens.images(at((u + x) * ring, y * ring, D))).reduce((a, b) => a + b.gain, 0);
    }
    expect(hits * (2 * wide / n) ** 2 / (Math.PI * size * size) / (sum / all)).toBeCloseTo(1, 1);
  });
  it('takes wide masses by their fields, and several one behind the other', () => {
    const far = 1e6 * KPC,
      D = 2e6 * KPC,
      ring = sisEinstein(250, local(1e6), local(2e6)),
      galaxy: Mass = { id: 'g', at: [0, 0, -far], field: sis(250), up: [0, 1, 0] },
      lens = valueOf(Lenses.create([galaxy], ring / 100)),
      [a, b] = valueOf(lens.images(at(.4 * ring, 0, D)));
    expect(Math.atan2(a!.at[0], -a!.at[2]) / ring).toBeCloseTo(1.4, 3);
    expect(Math.atan2(b!.at[0], -b!.at[2]) / ring).toBeCloseTo(-.6, 3);
    expect(a!.gain).toBeCloseTo(3.5, 1);
    expect(b!.gain).toBeCloseTo(1.5, 1);
    expect(a!.later).toBeNull();
    const d: Vector3 = [2 * ring, 0, -1],
      one = valueOf(lens.from(d))!,
      half: Mass = { ...galaxy, id: 'h', at: [0, 0, -1.0001 * far] },
      two = valueOf(valueOf(Lenses.create([half, galaxy], ring / 100)).from(d))!;
    expect((d[0] - two[0]) / (d[0] - one[0])).toBeCloseTo(2, 2);
  });
  it('says when light falls in, and does not pretend to know holes that turn', () => {
    const g = gravityRadius(SUN),
      hole = valueOf(Lenses.create([point(SUN, 75 * g, 'hole')], PIXEL));
    expect(valueOf(hole.bend([.01, 0, -1]))).toEqual({ to: null, gain: 0, by: 'exact' });
    expect(valueOf(hole.from([Math.sin(.075), 0, -Math.cos(.075)]))).not.toBeNull();
    expect(Lenses.create([{ ...point(SUN, 1e9, 'hole'), metric: { kind: 'hole', spin: .5 } }], PIXEL)).toMatchObject({
      ok: false, error: { kind: 'metric', message: expect.stringContaining('not built') } });
    const close = valueOf(Lenses.create([point(SUN, 2 * g, 'hole')], PIXEL));
    expect(close.from([.5, 0, -1])).toMatchObject({ ok: false, error: { kind: 'eye', message: expect.stringContaining('outside') } });
  });
});

it('explains an unavailable lens view or a missing mass', async () => {
  const { pathView } = await import('../../../../../../src/engine/render/light/lens/path/view.dev');
  expect(pathView({ inspection: { frame: null }, bodies: null }, 'length')).toMatchObject({ ok: false, error: { kind: 'path' } });
  const renderer: Parameters<typeof pathView>[0] = {
    inspection: { frame: { order: [], eyeKm: [], width: 64, height: 40, focal: 40, view: v => [v[0]!, v[1]!, v[2]!] } },
    bodies: { bent: { kind: 'path', balls: [], holes: [{ ball: 'lost', suns: 1 }] } },
  };
  expect(pathView(renderer, 'turns')).toMatchObject({ ok: false, error: { kind: 'masses' } });
});
