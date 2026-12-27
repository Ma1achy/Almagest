import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { describe, expect, it } from 'vitest';
import { MARCH_WGSL as march } from '../../src/engine/volume/march-wgsl';
import field from '../../src/engine/volume/shaders/stellar-field.wgsl?raw';
import { compileBandLut, galaxyRedshifts, observationAt } from '../../src/makers/galaxy/spectra';
import { VT_FRAME_ROWS, VT_SYSTEM_ROWS, VtBandRows, VtSysRow, VtSysRows } from '../../src/engine/volume/layout';
import { LUT_FLUX } from '../../src/makers/galaxy/band-table';
import { makeDefaultObs } from '../../src/session/defaults';

const source = field + march;
const fn = (name: string) => {
  const at = source.indexOf(`fn ${name}(`);
  let depth = 0, i = source.indexOf('{', at);
  do { if (source[i] === '{') depth++; else if (source[i] === '}') depth--; i++; } while (depth);
  return source.slice(at, i);
};

describe('each galaxy is seen through the picture\'s bands at its own redshift', () => {
  // The march's own accumulator, over a ray that crosses one galaxy and then another.
  it('dims and lights a ray through two galaxies by each one\'s own rows', () => {
    const rows = VT_FRAME_ROWS + 2 * VT_SYSTEM_ROWS, tables = new Float32Array(4 * rows);
    const k = [[1.3, 1, .75], [2.6, 1.9, 1.4]], gas = [[1, 2, 3], [.5, 7, .25]];
    const peak = new Uint32Array(256), bits = new Float32Array(peak.buffer);
    k.forEach((x, s) => { tables.set([...x, 1], 4 * (VT_FRAME_ROWS + VT_SYSTEM_ROWS * s + VtSysRow.bands)); bits.set(gas[s]!, 32 * s); });
    const code = `
      alias Light = vec3f;
      ${VtSysRows.wgsl()}
      ${VtBandRows.wgsl()}
       const DV_CROSS: u32 = 24u;
      @group(0) @binding(0) var<storage, read> vt_tables: array<vec4f>;
      @group(0) @binding(1) var<storage, read> peak: array<u32>;
      @group(0) @binding(2) var<storage, read_write> result: array<vec4f>;
      struct TestSystem { tables: vec4u }
      var<private> vt_systems: array<TestSystem, 2>;
      var<private> m_sys: u32 = 0xFFFFFFFFu; var<private> m_ext: vec3f;
      ${march.match(/var<private> m_(?:shade|neb_\w+): [^;]+;/g)!.join('\n')}
      var<private> gas_hii: Light; var<private> gas_dig: Light; var<private> gas_hi: Light;
      var<private> m_tau: f32; var<private> m_trans: Light; var<private> m_emis: Light;
      var<private> m_cross: array<f32, 24>; var<private> m_k: u32; var<private> m_threshold: f32;
      var<private> m_start: f32; var<private> m_finish: f32; var<private> m_tail_m: f32; var<private> m_tail_c: f32;
      var<private> dv_cross_first: f32 = 0.002; var<private> dv_cross_ratio: f32 = 1.5;
      fn vt_band(sys: u32, k: u32) -> vec4f { return vt_tables[${VT_FRAME_ROWS}u + ${VT_SYSTEM_ROWS}u * sys + VT_SYS_BANDS + k]; }
      ${['l_peak', 'l_mul', 'l_each', 'l_any', 'l_show', 'b_attn', 'b_self', 'l_attn', 'l_self', 'l_ext', 'l_nebula_of', 'l_rim_of', 'm_enter', 'dv_cross_level'].map(fn).join('\n')}
      ${fn('m_interval').replace(/if \(!stars_inline[\s\S]*?\n  \}\n/, '').replace(/\n\s*sg_\w+\(.*\);/g, '')}
      @compute @workgroup_size(1) fn main() {
        vt_systems[0].tables.x = ${VT_FRAME_ROWS}u; vt_systems[1].tables.x = ${VT_FRAME_ROWS + VT_SYSTEM_ROWS}u;
        m_trans = vec3f(1.0); m_threshold = 0.002;
        m_enter(0u); m_interval(1.0, 2.0, 0.7, gas_hii, 1.5, true, 1.0);
        m_enter(1u); m_interval(5.0, 6.0, 0.4, gas_hii, 5.5, true, 1.0);
        result[0] = vec4f(m_trans, m_tau); result[1] = vec4f(m_emis, 0.0);
      }`;
    const out = new Float32Array(8);
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [tables, peak, out] });
    for (let c = 0; c < 3; c++) {
      const a = k[0]![c]! * .7, b = k[1]![c]! * .4, mean = (x: number) => (1 - Math.exp(-x)) / x;
      expect(out[c]! / Math.exp(-(a + b))).toBeCloseTo(1, 5);
      expect(out[4 + c]! / (gas[0]![c]! * mean(a) + Math.exp(-a) * gas[1]![c]! * mean(b))).toBeCloseTo(1, 5);
    }
    expect(out[3]).toBeCloseTo(1.1, 5);
  });

  it('leaves a galaxy at the scene\'s redshift alone, and dims the rest by (1 + z)^-3', () => {
    const obs = { ...makeDefaultObs(), redshiftZ: .1, distanceMpc: 400 };
    expect(observationAt(obs, .1)).toBe(obs);
    expect(galaxyRedshifts({}, obs)).toEqual([.1]);
    expect(galaxyRedshifts({ placements: [{ centre: [0, 0, 0], angleDeg: 0, scale: 1 }, { centre: [1, 0, 0], angleDeg: 0, scale: 1, redshiftZ: .5 }] }, obs)).toEqual([.1, .5]);
    const flux = (o: typeof obs) => compileBandLut(o).lut[LUT_FLUX]!;
    expect(flux(observationAt(obs, .5)) / flux(obs)).toBeCloseTo((1.1 / 1.5) ** 3, 5);
  });
});
