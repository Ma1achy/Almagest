import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { COLUMN, FINE, columnCode, pageWords } from '../../../../../src/kinds/land/weather/columns/pages';
import { able as hasNative, runNative } from '../../../helpers/native';

function evalCondensateLaw(cases: readonly [number, number, number, number, number, number][]) {
  const code = columnCode() + `
@group(0) @binding(4) var<storage, read> reqA: array<vec4f>;
@group(0) @binding(5) var<storage, read> reqB: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> res: array<vec4f>;
@compute @workgroup_size(1) fn evalStephens(@builtin(global_invocation_id) gid: vec3u) {
  let a = reqA[gid.x];
  let b = reqB[gid.x];
  res[gid.x] = vec4f(
    sat_vapour_pa(a.x),
    adiabatic_lwc_rate(a.x, a.y),
    stephens_tau(a.x, a.z, a.w, b.x, b.y, b.z),
    espy_lcl_km(a.x, b.w),
  );
}`;
  const reqA = new Float32Array(cases.length * 4);
  const reqB = new Float32Array(cases.length * 4);
  cases.forEach((c, i) => {
    reqA.set([c[0], 94300, c[1], 0], i * 4);
    reqB.set([c[2], c[3], c[4], c[5]], i * 4);
  });
  const out = new Float32Array(cases.length * 4);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('evalStephens', cases.length, {
    0: { 0: new ArrayBuffer(160), 1: new Float32Array(FINE), 2: new Float32Array(4), 3: new Float32Array(24), 4: reqA, 5: reqB, 6: out },
  });
  return cases.map((_, i) => ({
    esPa: out[i * 4]!,
    cwKgM4: out[i * 4 + 1]!,
    tau: out[i * 4 + 2]!,
    lclKm: out[i * 4 + 3]!,
  }));
}

function evalColumnTile(tsK: number, rhLow: number, sea: number, rhMid = 0.45, vapourKgM2 = 20) {
  const size = 4;
  const n = size * size;
  const fine = new Float32Array(n * FINE);
  const land = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const o = i * FINE;
    fine[o + 1] = rhMid > 0.7 ? 0.2 : 0;
    fine[o + 2] = rhMid > 0.7 ? 0.2 : 0;
    fine[o + 4] = rhLow;
    fine[o + 5] = rhMid;
    fine[o + 6] = rhMid;
    fine[o + 7] = 0.25;
    fine[o + 10] = 22.0;
    fine[o + 11] = 8.0;
    fine[o + 12] = 2.0;
    fine[o + 13] = 16.0;
    fine[o + 14] = 4.0;
    fine[o + 16] = tsK;
    fine[o + 17] = 0.04;
    fine[o + 18] = 0; fine[o + 19] = 0; fine[o + 20] = 1;
    fine[o + 21] = 0; fine[o + 22] = 0; fine[o + 23] = 1;
    fine[o + 26] = sea;
    fine[o + 27] = 0; fine[o + 28] = 0; fine[o + 29] = 1;
    fine[o + 30] = 0; fine[o + 31] = 0; fine[o + 32] = 1;
    fine[o + 33] = 1.0;
    fine[o + 34] = 1.0;
    fine[o + FINE - 1] = vapourKgM2;
    land[i * 4] = sea > 0.5 ? -0.1 : 0.0;
  }
  const baseCode = columnCode().replace(/struct Tile[\s\S]*$/, '') + `
@compute @workgroup_size(1) fn runCols(@builtin(global_invocation_id) gid: vec3u) {
  let x = gid.x % P.size;
  let y = gid.x / P.size;
  let c = column(at_(f32(x), f32(y)), gid.x);
  for (var k = 0u; k < K; k++) { page[gid.x * K + k] = c[k]; }
}`;
  const uniform = new Float32Array(pageWords({ c: [0, 0, 1], half: 8, size, radiusKm: 6371, hours: 48 }));
  const page = runNative(baseCode, [uniform, fine, land, new Float32Array(n * COLUMN)], n);
  let tauSum = 0;
  let midTauSum = 0;
  let baseSum = 0;
  for (let i = 0; i < n; i++) {
    const o = i * COLUMN;
    tauSum += page[o + 2]! * Math.max(page[o + 1]! - page[o]!, 0);
    midTauSum += page[o + 14]! * Math.max(page[o + 13]! - page[o + 12]!, 0);
    baseSum += page[o]!;
  }
  return { meanTau: tauSum / n, midTau: midTauSum / n, meanBaseKm: baseSum / n };
}

it('derives optical depth from Bolton Clausius-Clapeyron adiabatic condensate and Stephens (1978)', () => {
  const got = evalCondensateLaw([
    [273.15, 0.6, 0.35, 0.66, 1.0, 0.85],
    [293.15, 0.6, 0.35, 0.66, 1.0, 0.85],
    [284.0, 0.6, 0.35, 0.66, 1.0, 0.85],
    [289.0, 0.7, 0.35, 0.66, 1.0, 0.80],
    [289.0, 0.7, 0.35, 0.66, 0.0, 0.80],
    [289.0, 0.7, 0.70, 0.66, 1.0, 0.80],
    [300.0, 0.7, 0.45, 0.66, 1.0, 0.80],
    [272.0, 0.7, 0.45, 0.66, 1.0, 0.80],
    [289.0, 0.7, 0.0, 0.66, 1.0, 0.50],
  ]);

  expect(got[0]!.esPa).toBeCloseTo(611.2, 0);
  expect(got[1]!.esPa).toBeGreaterThan(2320);
  expect(got[1]!.esPa).toBeLessThan(2360);
  expect(got[2]!.cwKgM4).toBeGreaterThan(1.9e-6);
  expect(got[2]!.cwKgM4).toBeLessThan(2.4e-6);

  expect(got[3]!.tau).toBeGreaterThan(9);
  expect(got[3]!.tau).toBeLessThan(16);
  expect(got[4]!.tau / got[3]!.tau).toBeGreaterThan(1.4);
  expect(got[4]!.tau / got[3]!.tau).toBeLessThan(1.65);

  const ratio2h = got[5]!.tau / got[3]!.tau;
  expect(ratio2h).toBeGreaterThan(2.8);
  expect(ratio2h).toBeLessThan(3.4);

  expect(got[6]!.tau).toBeGreaterThan(got[7]!.tau * 1.8);
  expect(got[8]!.tau).toBe(0);
  expect(got[8]!.lclKm).toBeGreaterThan(got[3]!.lclKm * 2.0);
});

it.skipIf(!hasNative)('leaves the same humid air cloudless without vapour', () => {
  expect(evalColumnTile(289, 0.88, 1, 0.45, 0).meanTau).toBe(0);
  expect(evalColumnTile(289, 0.88, 1).meanTau).toBeGreaterThan(3);
});

it('keeps humid columns cloudy and raises the base in drier air', () => {
  if (!hasNative) return;
  const marineWarm = evalColumnTile(289, 0.88, 1.0);
  const drier = evalColumnTile(289, 0.58, 1.0);
  const marineMid = evalColumnTile(292, 0.65, 1.0, 0.94);

  expect(marineWarm.meanTau).toBeGreaterThan(3);
  expect(marineMid.midTau).toBeGreaterThan(1);
  expect(drier.meanBaseKm).toBeGreaterThan(marineWarm.meanBaseKm * 1.8);
});

it.skip('later: more water in warm cloud, more and smaller drops over land (the law itself has to change first)', () => {
  const marineWarm = evalColumnTile(289, 0.88, 1.0);
  const marineCold = evalColumnTile(274, 0.88, 1.0);
  const marineMid = evalColumnTile(292, 0.65, 1.0, 0.94);
  const landMid = evalColumnTile(292, 0.65, 0.0, 0.94);
  expect(marineWarm.meanTau).toBeGreaterThan(marineCold.meanTau * 1.25);
  expect(landMid.midTau).toBeGreaterThan(marineMid.midTau * 1.04);
});
