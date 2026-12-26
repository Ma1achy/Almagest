import { describe, expect, test } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import comp from '../../src/engine/volume/shaders/dust-composition.wgsl?raw';
import {
  draineAlbedo, draineG, dustCompositionUniform, f99, f99Relative, qPAH, rVFromDensity,
} from '../../src/makers/galaxy/physics/dust/composition';

describe('dust composition', () => {
  test('Fitzpatrick 1999 reproduces its defining colours', () => {
    for (const r of [2.5, 3.1, 4.0, 5.5]) {
      // A(V)/E(B-V) = R_V and A(B) - A(V) = E(B-V) by construction (to the spline's anchors).
      expect(f99(0.55, r)).toBeCloseTo(r, 0);
      expect(f99(0.44, r) - f99(0.55, r)).toBeGreaterThan(0.95);
      expect(f99(0.44, r) - f99(0.55, r)).toBeLessThan(1.08);
    }
    // R_V 3.1: A(K)/A(V) ~ 0.11, A(B)/A(V) ~ 1.33; higher R_V is greyer.
    expect(f99Relative(2.2, 3.1)).toBeCloseTo(0.112, 2);
    expect(f99Relative(0.44, 3.1)).toBeCloseTo(1.34, 1);
    expect(f99Relative(0.44, 5.5)).toBeLessThan(f99Relative(0.44, 4.0));
    expect(f99Relative(0.44, 4.0)).toBeLessThan(f99Relative(0.44, 3.1));
    // The 2175 A bump weakens relative to V as R_V grows.
    expect(f99Relative(0.2175, 5.5)).toBeLessThan(f99Relative(0.2175, 3.1));
  });

  test('Draine optics: dense (high R_V) dust scatters more and more forward', () => {
    expect(draineAlbedo(0.55, 3.1)).toBeCloseTo(0.68, 3);
    expect(draineAlbedo(0.55, 5.5)).toBeCloseTo(0.76, 3);
    expect(draineG(0.55, 4.0)).toBeCloseTo(0.57, 3);
    expect(draineG(0.65, 5.5)).toBeGreaterThan(draineG(0.65, 3.1));
  });

  test('R_V follows density and PAHs follow metallicity', () => {
    expect(rVFromDensity(1)).toBe(3.1);
    expect(rVFromDensity(1e5)).toBe(5.5);
    expect(rVFromDensity(1000)).toBeGreaterThan(3.1);
    expect(rVFromDensity(1000)).toBeLessThan(5.5);
    expect(qPAH(8.7)).toBeCloseTo(0.0355, 6);
    expect(qPAH(7.8)).toBeCloseTo(0.010, 6);
    expect(qPAH(8.7, 1)).toBe(0);
  });

  const kExt = [0.80, 1.0, 1.31] as const;
  const u = dustCompositionUniform({
    kExt, restLambdaUm: [0.65, 0.55, 0.44], albedo: [0.67, 0.68, 0.67], g: [0.50, 0.54, 0.57], kpcPerUnit: 4.737963903587083,
    oh0: 9.1, ohGradPerKpc: -0.06,
  });

  test('the per-band fit is exact at R_V 3.1 and follows F99 elsewhere', () => {
    for (let c = 0; c < 3; c++) expect(u[c]).toBeCloseTo(kExt[c]!, 6);
    const lam = [0.65, 0.55, 0.44];
    for (const r of [2.5, 4.0, 5.5]) {
      for (let c = 0; c < 3; c++) {
        const fit = u[c]! + u[4 + c]! * (1 / r - 1 / 3.1);
        const exact = kExt[c]! * f99Relative(lam[c]!, r) / f99Relative(lam[c]!, 3.1);
        expect(Math.abs(fit - exact) / exact).toBeLessThan(0.02);
      }
    }
  });

  test('WGSL dust_optics matches the uniform model', () => {
    const v4 = (o: number) => `vec4f(${Array.from(u.slice(o, o + 4)).map(x => x.toFixed(9)).join(', ')})`;
    const code = `${comp}
      const u_dust_comp = DustComposition(${[0, 4, 8, 12, 16, 20, 24, 28, 32].map(v4).join(', ')});
      @group(0) @binding(0) var<storage, read_write> result: array<f32>;
      @compute @workgroup_size(1) fn main() {
        let thin = dust_optics(1.0 * u_dust_comp.units.x);
        let dense = dust_optics(1e5 * u_dust_comp.units.x);
        result[0] = thin.r_v; result[1] = dense.r_v;
        result[2] = thin.k.z / thin.k.x; result[3] = dense.k.z / dense.k.x;
        result[4] = dense.albedo.y; result[5] = dense.g.y;
        result[6] = dust_q_pah(0.0, 0.0); result[7] = dust_q_pah(30.0 / 4.737963903587083, 0.0);
      }`;
    const r = new Float32Array(8);
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [r] });
    expect(r[0]).toBeCloseTo(3.1, 4);
    expect(r[1]).toBeCloseTo(5.5, 4);
    expect(r[2]).toBeCloseTo(1.31 / 0.80, 3);
    // Dense dust reddens less per unit tau_V (greyer cores).
    expect(r[3]).toBeLessThan(r[2]!);
    expect(r[3]).toBeCloseTo((u[2]! + u[6]! * (1 / 5.5 - 1 / 3.1)) / (u[0]! + u[4]! * (1 / 5.5 - 1 / 3.1)), 3);
    expect(r[4]).toBeGreaterThan(0.68);
    expect(r[5]).toBeGreaterThan(0.54);
    expect(r[6]).toBeCloseTo(0.0355, 5);
    expect(r[7]).toBeCloseTo(0.010, 5);
  });
});
