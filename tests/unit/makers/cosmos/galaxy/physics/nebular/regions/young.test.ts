import { describe, expect, it } from 'vitest';
import { octDecode } from '../../../../../../../../src/makers/cosmos/galaxy/physics/nebular/regions/octa';
import { youngAt, youngBodies, youngRay, youngUnit, YoungKind } from '../../../../../../../../src/makers/cosmos/galaxy/physics/nebular/regions/young';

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
      expect(sum, `kind ${kind}`).toBeGreaterThan(kind === YoungKind.TEARDROP ? 0.8 : 0.9); expect(sum, `kind ${kind}`).toBeLessThan(1.08);
    }
  });
  it('keep a finite shape everywhere', () => {
    const o = new Float64Array(3);
    for (const kind of [0, 1, 2]) {
      expect(youngUnit(kind, 0.2, kind === 1 ? 0.02 : 1, 24)).toBeGreaterThan(0);
      for (let i = 0; i < 2000; i++) {
        const d = octDecode((i * 0.618) % 1, (i * 0.755) % 1), r = 2 * ((i * 0.313) % 1);
        youngAt(kind, 0.7, kind === 0 ? 4 : 0.02, d[0] * r, d[1] * r, d[2] * r, o);
        expect(o.every(x => Number.isFinite(x) && x >= 0)).toBe(true);
      }
    }
  });
});
