import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import lib from '../../src/shaders/photometric/volume/neb-fields.wgsl?raw';
import probe from '../../src/shaders/photometric/volume/neb-fields-probe.wgsl?raw';
import grid from '../../src/photometric/physics/data/nebular-lines.json';
import { alphaFePrior, composition, depletionStrength } from '../../src/photometric/physics/abundances';
import { lineBandFlux, nebularLines, nebularRestUm } from '../../src/photometric/physics/gas/nebula';
import { caseBPerPhoton } from '../../src/photometric/physics/gas/lines';
import {
  COMP_NF, COMP_NOH, DIG_AGE_YR, ION_FATE, compDust, recombinationFromQ, DIG_LOG_U, NEB_LOG_AGE, NEB_LOG_U, NEB_LOG_Z, compSample, compositionTable,
  gasPhaseOH, hiiShell, meanLogU, nebBandTable, nebEmit3, nebWeight, shellChord, type NebFrame,
} from '../../src/photometric/physics/nebular/fields';

const BANDS = ['hst.acs.f814w', 'hst.acs.f658n', 'hst.acs.f435w'] as const;
const comp = compositionTable();
const neb = nebBandTable(BANDS);
const frame: NebFrame = { hiiLogU: -3, hiiAgeYr: 3e6, digLogU: DIG_LOG_U, digAgeYr: DIG_AGE_YR, scale: 1e15 };

describe('composition field', () => {
  it('reproduces abundances.ts between its nodes', () => {
    let worst = 0;
    for (const oh of [7.12, 7.83, 8.37, 8.69, 9.03]) for (const nH of [0.03, 0.4, 7, 200]) {
      const fStar = depletionStrength('cold', nH);
      const a = alphaFePrior(oh) + 0.1;
      const c = composition(oh, 'cold', nH, a);
      const s = compSample(comp, oh, fStar), d = compDust(comp, oh, fStar, a);
      worst = Math.max(worst, Math.abs(s[0] - (12 + Math.log10(c.gas.O))), Math.abs(Math.log10(d.dustToGas / c.dustToGas)),
        Math.abs(d.silicate - c.silicate));
    }
    console.log('composition table worst |d log| between nodes:', worst.toExponential(2));
    expect(worst).toBeLessThan(2e-3);
  });

  it('depletes O more in dense phases and returns it in ionised gas', () => {
    const neutral = gasPhaseOH(comp, 8.69, [1, 0, 0, 0], 0);
    const warm = gasPhaseOH(comp, 8.69, [0, 0, 1, 0], 0);
    const ionised = gasPhaseOH(comp, 8.69, [1, 0, 0, 0], 1);
    expect(neutral).toBeLessThan(warm);
    expect(ionised).toBeGreaterThan(neutral);
  });
});

describe('nebular field', () => {
  it('weights lines into bands as lineBandFlux does', () => {
    // A grid node: the table must equal the direct sum there (continuum aside).
    const iz = NEB_LOG_Z.indexOf(0), ia = 2, iu = 2;
    const oh = 8.69, age = 10 ** NEB_LOG_AGE[ia]!, u = NEB_LOG_U[iu]!;
    const l = nebularLines({ q: 1, log10U: u, oh, ageYr: age, neCm3: 100 });
    const w = nebWeight(neb, oh, age, u);
    // F658N: lines dominate; per Hz = (per unit ln lambda) / c in um.
    const direct = lineBandFlux(l, BANDS[1]) * 1e-4 / 2.99792458e10 / l.Ha;
    expect(w[1] / direct).toBeGreaterThan(1);
    expect(w[1] / direct).toBeLessThan(1.05);
    expect(w[3] / caseBPerPhoton('Ha', 1e4, 100)).toBeGreaterThan(0.8);
    void iz; void iu;
  });

  it('puts the DIG redder in [NII]+[SII] than H II regions', () => {
    const r = nebularLines({ q: 1, log10U: DIG_LOG_U, oh: 8.69, ageYr: DIG_AGE_YR, neCm3: 1 });
    const h = nebularLines({ q: 1, log10U: -3, oh: 8.69, ageYr: 3e6, neCm3: 100 });
    expect((r.NII6584 + r.SII6716) / r.Ha).toBeGreaterThan((h.NII6584 + h.SII6716) / h.Ha);
  });

  it('matches its WGSL on the interpreter', () => {
    const states = [[8.69, 0.5, 3e6, -3], [7.9, 0.2, 1.2e6, -2.4], [8.95, 0.9, 6e6, -3.7], [7.2, 0, 2e7, -1.2]];
    const u = new Float32Array([frame.hiiLogU, frame.hiiAgeYr, frame.digLogU, frame.digAgeYr, frame.scale, 0, 0, 0]);
    const out = new Float32Array(16 * states.length);
    const code = `${lib}
      @group(0) @binding(0) var<storage, read> vt_comp: array<vec4f>;
      @group(0) @binding(1) var<storage, read> vt_neb: array<vec4f>;
      @group(0) @binding(2) var<storage, read> u_neb_raw: array<vec4f>;
      @group(0) @binding(3) var<storage, read_write> result: array<vec4f>;
      ${probe.match(/@compute[\s\S]*/)![0].replace(/probe_in\[i\]/, 'P[i]').replace('arrayLength(&probe_in)', `${states.length}u`).replace(/probe_out/g, 'result')}
    `.replace('const NEB_SOLAR_OH', `const P = array<vec4f, ${states.length}>(${states.map(s => `vec4f(${s.map(v => v.toFixed(6)).join(', ')})`).join(', ')});\nconst NEB_SOLAR_OH`)
      .replace(/u_neb\.(hii|units)/g, (_m, k) => k === 'hii' ? 'u_neb_raw[0]' : 'u_neb_raw[1]');
    // The interpreter has no uniform structs from raw buffers: read the frame from storage.
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', 1, { 0: [comp, neb, u, out] });
    states.forEach(([oh, f, age, logU], i) => {
      const c = compSample(comp, oh!, f!), w = nebWeight(neb, oh!, age!, logU!);
      const e = nebEmit3(neb, frame, [1, 0.5, 0.2, oh!]);
      for (let k = 0; k < 4; k++) {
        expect(out[16 * i + k]).toBeCloseTo(c[k]!, 4);
        expect(out[16 * i + 4 + k]! / w[k]!).toBeCloseTo(1, 4);
      }
      for (let k = 0; k < 3; k++) expect(out[16 * i + 8 + k]! / e[k]!).toBeCloseTo(1, 4);
      expect(out[16 * i + 11]).toBeCloseTo(depletionStrength('cold', f! * 100), 4);
      const dust = compDust(comp, oh!, f!, 0.2);
      expect(out[16 * i + 12]! / dust.dustToGas).toBeCloseTo(1, 4);
      expect(out[16 * i + 13]).toBeCloseTo(dust.silicate, 4);
    });
  });

  it('keeps the WGSL grid axes equal to the baked grid', () => {
    const axes = (name: string) => lib.match(new RegExp(`${name} = array<f32, \\d+>\\(([^)]*)\\)`))![1]!.split(',').map(Number);
    expect(axes('NEB_LOG_Z')).toEqual(grid.log10ZSolar);
    expect(axes('NEB_LOG_U')).toEqual(grid.log10U);
    axes('NEB_LOG_AGE').forEach((v, i) => expect(v).toBeCloseTo(Math.log10(grid.ageYr[i]!), 9));
    expect(lib).toContain(`COMP_NOH: u32 = ${COMP_NOH}u`);
    expect(lib).toContain(`COMP_NF: u32 = ${COMP_NF}u`);
  });
});

describe('ionising photon fate', () => {
  it('recombines (1 - dust)(1 - escape) of Q, split between H II and DIG', () => {
    const r = recombinationFromQ(1e50);
    const all = 1e50 * caseBPerPhoton('Ha', 1e4, 100);
    expect((r.hii + r.dig) / all).toBeCloseTo((1 - ION_FATE.dustInHii) * (1 - ION_FATE.escape), 9);
    expect(r.dig / (r.hii + r.dig)).toBeCloseTo(ION_FATE.dig, 9);
  });
});

describe('H II shell prims', () => {
  it('conserve recombinations at any cavity size and give a Strömgren U', () => {
    for (const age of [1e6, 3e6, 8e6]) {
      const s = hiiShell(1e50, 10, 8.69, age, 8.6);
      const vol = 4 / 3 * Math.PI * (s.rOutPc ** 3 - s.rInPc ** 3) * 3.085677581e18 ** 3;
      const ha = s.jHa * vol, expected = 1e50 * caseBPerPhoton('Ha', s.teK, 10);
      expect(Math.abs(ha / expected - 1)).toBeLessThan(1e-6);
      expect(s.rOutPc).toBeGreaterThan(s.rInPc);
      expect(s.logU).toBeLessThan(-1.5);
      expect(s.logU).toBeGreaterThan(-4.5);
    }
    // Projected: the chord integral over the disc returns the volume.
    const s = hiiShell(1e49, 30, 8.4, 4e6, 8.3);
    let area = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) { const b = (i + .5) / n * s.rOutPc; area += 2 * Math.PI * b * shellChord(s, b) * s.rOutPc / n; }
    expect(area / (4 / 3 * Math.PI * (s.rOutPc ** 3 - s.rInPc ** 3))).toBeCloseTo(1, 3);
    // A limb-brightened ring: the chord peaks at the cavity edge.
    expect(shellChord(s, s.rInPc)).toBeGreaterThan(shellChord(s, 0));
  });

  it('gives the smooth remainder the Q-weighted U of its regions', () => {
    const u = meanLogU([{ q: 1e50, neCm3: 10 }, { q: 1e48, neCm3: 3.5 }]);
    expect(u).toBeGreaterThan(-3);
    expect(u).toBeLessThan(-2.5);
    void nebularRestUm;
  });
});
