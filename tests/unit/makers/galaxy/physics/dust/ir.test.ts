import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import lib from './ir-reference.wgsl?raw';
import dustIr from '../../../../../../src/makers/galaxy/physics/data/light/dust-ir.json';
import { DUST_IR_Q_PAH, DUST_MASS_PER_H, dustIrBandTable, dustIrEmit3 } from '../../../../../../src/makers/galaxy/physics/nebular/fields';

// S4: dust emission from the radiation field with local energy balance.
describe('dust IR field', () => {
  it('emits exactly the absorbed power at every node', () => {
    let worst = 0;
    const lam = dustIr.lambdaUm;
    dustIr.log10LnuPerP.forEach((rows) => rows.forEach((row) => {
      // int L_nu dnu / P over 1-1000 um (the spectrum below 1 um is < 0.1 %).
      let s = 0;
      for (let i = 1; i < lam.length; i++) {
        const nu = (l: number) => 2.99792458e14 / l;
        s += 0.5 * (10 ** row[i]! * nu(lam[i]!) + 10 ** row[i - 1]! * nu(lam[i - 1]!)) * Math.log(lam[i]! / lam[i - 1]!);
      }
      worst = Math.max(worst, Math.abs(s - 1));
    }));
    console.log('dust IR energy balance worst |int L_nu dnu / P - 1|:', worst.toExponential(2));
    expect(worst).toBeLessThan(0.01);
  });

  it('reproduces Draine & Li band emissivities through the real filters', () => {
    // DL07 U1.00_1.00_MW3.1_30 header: nu P_nu(band) per H (erg/s/H) at the band reference wavelength.
    const ref: [string, number, number][] = [['spitzer.irac.i4', 7.872, 4.992e-25], ['spitzer.mips.24', 23.68, 1.715e-25],
      ['spitzer.mips.70', 71.42, 1.454e-24], ['spitzer.mips.160', 155.9, 2.683e-24], ['herschel.spire.psw', 250, 1.054e-24]];
    const rows: string[] = [];
    for (let k = 0; k < ref.length; k += 3) {
      const set = ref.slice(k, k + 3);
      while (set.length < 3) set.push(set[0]!);
      const t = dustIrBandTable(set.map((r) => r[0]) as [string, string, string]);
      // U = 1 at q_PAH 2.50 %: power per H 4.450e-24.
      const pAbs = 4.450e-24 / DUST_MASS_PER_H;
      const e = dustIrEmit3(t, pAbs, DUST_MASS_PER_H, DUST_IR_Q_PAH[3]!);
      set.forEach(([id, um, want], c) => {
        const got = e[c]! * 2.99792458e14 / um;
        rows.push(`${id} ${(got / want).toFixed(3)}`);
        expect(Math.abs(got / want - 1), id).toBeLessThan(0.1);
      });
    }
    console.log('dust IR band / DL07 band:', rows.join('; '));
  });

  it('warms with the radiation field: more power, bluer far-IR', () => {
    const t = dustIrBandTable(['spitzer.mips.70', 'spitzer.mips.160', 'spitzer.mips.24']);
    const p = 4.45e-24 / DUST_MASS_PER_H;
    const a = dustIrEmit3(t, p, 1, 0.025), b = dustIrEmit3(t, 30 * p, 1, 0.025);
    expect(b[0] / b[1]).toBeGreaterThan(a[0] / a[1]);
    // PAH-rich dust is brighter at 8 um, per unit absorbed power.
    const i = dustIrBandTable(['spitzer.irac.i4', 'spitzer.irac.i4', 'spitzer.irac.i4']);
    expect(dustIrEmit3(i, p, 1, 0.0458)[0]).toBeGreaterThan(2 * dustIrEmit3(i, p, 1, 0.0047)[0]);
  });

  it('matches its WGSL on the interpreter', () => {
    const t = dustIrBandTable(['spitzer.irac.i4', 'spitzer.mips.24', 'spitzer.mips.160']);
    const states = [[1e2, 1, 0.025], [3e3, 2e-3, 0.0047], [7e5, 0.5, 0.0458], [20, 1, 0.031]];
    const out = new Float32Array(4 * states.length);
    const code = `${lib}
      @group(0) @binding(0) var<storage, read> vt_dust_ir: array<vec4f>;
      @group(0) @binding(1) var<storage, read_write> result: array<vec4f>;
      @compute @workgroup_size(1) fn main() {
        ${states.map((s, i) => `result[${i}] = vec4f(dust_ir_emit3(${s.map((v) => v.toExponential(6)).join(', ')}), 0.0);`).join('\n        ')}
      }`;
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [t, out] });
    states.forEach((s, i) => {
      const e = dustIrEmit3(t, s[0]!, s[1]!, s[2]!);
      for (let c = 0; c < 3; c++) expect(out[4 * i + c]! / e[c]!).toBeCloseTo(1, 4);
    });
  });
});
