// Single scattering from one point star in a uniform medium, through the
// sampler twin's vtEmit3 (the march's per-unit-kappa light; vt_hg carries 4 pi
// because the renderer's emissivities are power over 4 pi, as the stars').
// Along a sightline at impact parameter b the scattered intensity is
//   I = kappa w L / (4 pi) * int p(theta) / (4 pi r^2) ds * 4 pi / (4 pi)
// i.e. with the renderer's convention (intensity = emissivity / 4 pi):
//   g = 0: I = kappa w L / (16 pi b); any g: the same integral with the
// normalised HG phase (checked numerically on a fine grid).
import { expect, test } from 'vitest';
import { VtTwin, VT_LIGHT, type VtPhys, type V3 } from '../../src/photometric/volume/sample-twin';
import { buildFixture } from './vt-fixture';
import { VT_SYSTEM_FLOATS, VtSystemFloat } from '../../src/photometric/volume/layout';

function setup(g: number) {
  const fx = buildFixture();
  const t = fx.twin.tables;
  const row = (r: number, v: number[]) => t.set(v, 4 * r);
  row(0, [1, 1, 1, 1]);          // fr: extinction per kappa_V per band, fr.w scale
  row(1, [0.5, 0.5, 0.5, 1]);    // albedo per band, w on
  row(2, [g, g, g, 1]);          // HG g per band, one group
  row(3, [0, 0, 0, 0]);          // no dust IR
  const twin = new VtTwin(fx.twin);
  return { twin, t };
}

test.each([0, 0.6])('single star in a uniform medium, g = %s: vtEmit3 integrates to the closed form', (g) => {
  const { twin, t } = setup(g);
  const sys = 0;
  // Light-group row of the system (tables.y): centre (local) with no softening, luminosity L.
  const tw = twin as unknown as { toLocal(s: number, p: V3): V3; tree: { systems: Float32Array } };
  const sysw = tw.tree.systems;
  const lgRow = new Uint32Array(sysw.buffer, sysw.byteOffset, sysw.length)[sys * VT_SYSTEM_FLOATS + VtSystemFloat.tables + 1]!;
  const star: V3 = [0.1, -0.2, 0.05];
  const L = 3;
  const cl = tw.toLocal(sys, star);
  t.set([cl[0], cl[1], cl[2], 0], 4 * lgRow);
  t.set([L, L, L, 0], 4 * (lgRow + 1));
  const b = 0.3;
  const dir: V3 = [0, 0, -1];
  // Sightline x = star + (b, 0, s), looking along -z (out direction +z).
  const n = 200000, S = 400 * b;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const s = -S + (i + 0.5) * (2 * S / n);
    const x: VtPhys = { p: [star[0] + b, star[1], star[2] + s], sys, kappa: [1, 0, 0, 0], kappaClumped: 0, kappaHalo: 0, s2: 0, phi: [1, 1],
      mass: new Array(8).fill(0), mh: [0, 0, 0, 0], neb: [0, 0, 0, 0], shadow: new Array(8).fill(0) };
    sum += twin.vtEmit3(x, dir, 0, VT_LIGHT)[0]! * (2 * S / n);
  }
  const I = sum / (4 * Math.PI);
  // Reference: kappa w L/(4 pi) * int p_hg(theta)/(4 pi r^2) ... in the 4-pi convention:
  let ref = 0;
  const m = 200000;
  for (let i = 0; i < m; i++) {
    const s = -S + (i + 0.5) * (2 * S / m);
    const r2 = b * b + s * s;
    const cos = s / Math.sqrt(r2);   // star -> point direction vs out direction (+z)
    const hg = (1 - g * g) / (1 + g * g - 2 * g * cos) ** 1.5 / (4 * Math.PI);
    ref += 0.5 * L / (4 * Math.PI * r2) * hg * (2 * S / m);
  }
  // g = 0 closed form over the finite path |s| < S: kappa w L atan(S/b) / (8 pi^2 b) -> kappa w L / (16 pi b).
  if (g === 0) expect(ref / (0.5 * L * Math.atan(S / b) / (8 * Math.PI * Math.PI * b))).toBeCloseTo(1, 6);
  expect(I / ref).toBeGreaterThan(0.999);
  expect(I / ref).toBeLessThan(1.001);
});
