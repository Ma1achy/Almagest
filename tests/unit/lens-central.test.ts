/**
 * `lensAuto` (ADR 0128): the central (odd) image of a cored lens, and the cusp seeds. The oracle is
 * the f64 lens equation from `deflection`.
 */
import { describe, expect, it } from 'vitest';
import { presetParams } from '../../src/core/presets';
import { lensCentral, lensCounter, lensImage, lensSide } from '../../src/fallback/kernels/lens-sky';
import { deflection, lensModel, skyLens } from '../../src/sim/lens';
import { cameraOf, PLATE } from '../../src/view/camera';

function setup(preset: string, extra: Record<string, number> = {}) {
  const P = presetParams(preset, 7, { lensField: 1, ...extra });
  const L = skyLens(P, cameraOf(P));
  if (!L) throw new Error('no lens');
  return { P, L, M: lensModel(P, 1.3) };
}
const lensUnits = (L: { cos: number; sin: number; scale: number }, x: number, y: number) => {
  const dx = (x - PLATE / 2) / L.scale;
  const dy = (y - PLATE / 2) / L.scale;
  return [dx * L.cos + dy * L.sin, -dx * L.sin + dy * L.cos] as const;
};

describe('the central image (ADR 0128)', () => {
  it('is a root of the lens equation near the lens centre, strongly demagnified', () => {
    const { P, L, M } = setup('Lens: Einstein ring', { lensAuto: 1 });
    let found = 0;
    for (let i = 0; i < 40; i++) {
      const r = 0.25 * Math.sqrt((i + 0.5) / 40) * P.lensR * L.scale;
      const a = i * 2.39996;
      const sx = PLATE / 2 + r * Math.cos(a);
      const sy = PLATE / 2 + r * Math.sin(a);
      const c = lensCentral(L, sx, sy, true);
      if (!c) continue;
      found++;
      const th = lensUnits(L, c.x, c.y);
      const b = lensUnits(L, sx, sy);
      const al = deflection(M, th[0], th[1]);
      expect(Math.hypot(th[0] - al[0] - b[0], th[1] - al[1] - b[1])).toBeLessThan(0.01);
      expect(Math.hypot(th[0], th[1])).toBeLessThan(0.5 * P.lensR);
      expect(Math.abs(c.m[0] * c.m[3] - c.m[2] * c.m[1])).toBeLessThan(0.3);
    }
    expect(found).toBeGreaterThan(20);
  });

  it('is a different root from the primary, counter and side images', () => {
    const { P, L } = setup('Lens: Einstein ring', { lensAuto: 1 });
    const sx = PLATE / 2 + 0.08 * P.lensR * L.scale;
    const sy = PLATE / 2 + 0.03 * P.lensR * L.scale;
    const c = lensCentral(L, sx, sy, false);
    expect(c).not.toBeNull();
    const others = [
      lensImage(L, sx, sy, false),
      lensCounter(L, sx, sy, false),
      lensSide(L, sx, sy, 0, false),
      lensSide(L, sx, sy, 1, false),
    ];
    for (const o of others)
      if (o && c) expect(Math.hypot(o.x - c.x, o.y - c.y)).toBeGreaterThan(0.05 * L.scale * 0.9);
  });
});

describe('the images of a source near a cusp (ADR 0128)', () => {
  /** the roots of the lens equation off the centre, f64 Newton from a grid */
  function roots(M: ReturnType<typeof lensModel>, R: number, b: readonly [number, number]) {
    const out: number[][] = [];
    for (let gx = -3; gx <= 3; gx += 0.5)
      for (let gy = -3; gy <= 3; gy += 0.5) {
        let tx = gx * R;
        let ty = gy * R;
        for (let k = 0; k < 40; k++) {
          const al = deflection(M, tx, ty);
          const h = 1e-4;
          const ax = deflection(M, tx + h, ty);
          const ay = deflection(M, tx, ty + h);
          const A11 = 1 - (ax[0] - al[0]) / h;
          const A12 = -(ay[0] - al[0]) / h;
          const A21 = -(ax[1] - al[1]) / h;
          const A22 = 1 - (ay[1] - al[1]) / h;
          const rx = tx - al[0] - b[0];
          const ry = ty - al[1] - b[1];
          const det = A11 * A22 - A12 * A21 || 1e-9;
          let s1 = (A22 * rx - A12 * ry) / det;
          let s2 = (-A21 * rx + A11 * ry) / det;
          const sl = Math.hypot(s1, s2);
          if (sl > 0.5) {
            s1 *= 0.5 / sl;
            s2 *= 0.5 / sl;
          }
          tx -= s1;
          ty -= s2;
        }
        const al = deflection(M, tx, ty);
        if (
          Math.hypot(tx - al[0] - b[0], ty - al[1] - b[1]) < 1e-5 &&
          Math.hypot(tx, ty) > 0.5 * R &&
          !out.some((q) => Math.hypot((q[0] ?? 0) - tx, (q[1] ?? 0) - ty) < 0.02)
        )
          out.push([tx, ty]);
      }
    return out;
  }

  it('finds at least three images for a source whose bright images cluster near a cusp', () => {
    // an elongated lens with shear: a wide astroid caustic with clear cusps
    const { P, L, M } = setup('Lens: a quad', { lensAuto: 1, lensQ: 0.55, lensShear: 0.08 });
    let near = 0;
    let found3 = 0;
    for (let i = 0; i < 600; i++) {
      const r = (0.05 + 0.5 * Math.sqrt((i + 0.5) / 600)) * P.lensR * L.scale;
      const a = i * 2.39996;
      const sx = PLATE / 2 + r * Math.cos(a);
      const sy = PLATE / 2 + r * Math.sin(a);
      const b = lensUnits(L, sx, sy);
      const rs = roots(M, P.lensR, b);
      if (rs.length < 3) continue;
      // a cusp: three or more bright images, two of them close together
      let closest = Infinity;
      for (let p = 0; p < rs.length; p++)
        for (let q = p + 1; q < rs.length; q++)
          closest = Math.min(
            closest,
            Math.hypot(
              (rs[p]?.[0] ?? 0) - (rs[q]?.[0] ?? 0),
              (rs[p]?.[1] ?? 0) - (rs[q]?.[1] ?? 0),
            ),
          );
      if (!(closest < 1.0 * P.lensR)) continue;
      near++;
      const n =
        1 +
        (lensCounter(L, sx, sy, false) ? 1 : 0) +
        (lensSide(L, sx, sy, 0, false) ? 1 : 0) +
        (lensSide(L, sx, sy, 1, false) ? 1 : 0);
      if (n >= 3) found3++;
    }
    expect(near).toBeGreaterThan(10);
    expect(found3 / near).toBeGreaterThan(0.85);
  });
});
