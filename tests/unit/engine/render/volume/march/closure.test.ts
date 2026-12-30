import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import closureWgsl from '../../../../../../src/engine/render/volume/march/closure.wgsl?raw';

// source: Abramowitz & Stegun (1964) Table 25.4, 8-point Gauss-Legendre nodes/weights on [0, 1] (16 streams).
const GL8_MU = [
  0.019855071751232, 0.101666761293187, 0.237233795041836, 0.408282678752175,
  0.591717321247825, 0.762766204958164, 0.898333238706813, 0.980144928248768,
];
const GL8_W = [
  0.050614268145188, 0.111190517226687, 0.156853322938944, 0.181341891689181,
  0.181341891689181, 0.156853322938944, 0.111190517226687, 0.050614268145188,
];

// source: Stamnes et al. (1988), Appl. Opt. 27, 2502; 16-stream discrete-ordinates iterative conservative slab solver.
function solveDisortConservative(totalDepth: number, albedo: number, topIso: number, mu0: number, directFlux: number) {
  const nz = 120;
  const dz = totalDepth / nz;
  const jGrid = new Float64Array(nz + 1);
  const nMu = GL8_MU.length;
  const iDown = Array.from({ length: nMu }, () => new Float64Array(nz + 1));
  const iUp = Array.from({ length: nMu }, () => new Float64Array(nz + 1));
  const directSrc = new Float64Array(nz + 1);
  for (let k = 0; k <= nz; k++) {
    const t = k * dz;
    directSrc[k] = directFlux > 0 ? (directFlux / (4 * Math.PI)) * Math.exp(-t / mu0) : 0;
    jGrid[k] = topIso * 0.5 + directSrc[k]!;
  }
  const directBottom = directFlux > 0 ? mu0 * directFlux * Math.exp(-totalDepth / mu0) : 0;
  for (let iter = 0; iter < 500; iter++) {
    let fDownBottom = 0;
    for (let m = 0; m < nMu; m++) {
      const mu = GL8_MU[m]!;
      const step = dz / mu;
      const e = Math.exp(-step);
      iDown[m]![0] = topIso;
      for (let k = 0; k < nz; k++) {
        const src = 0.5 * (jGrid[k]! + jGrid[k + 1]! + directSrc[k]! + directSrc[k + 1]!);
        iDown[m]![k + 1] = iDown[m]![k]! * e + src * (1 - e);
      }
      fDownBottom += 2 * Math.PI * GL8_W[m]! * mu * iDown[m]![nz]!;
    }
    const groundRad = (albedo / Math.PI) * (fDownBottom + directBottom);
    for (let m = 0; m < nMu; m++) {
      const mu = GL8_MU[m]!;
      const step = dz / mu;
      const e = Math.exp(-step);
      iUp[m]![nz] = groundRad;
      for (let k = nz; k > 0; k--) {
        const src = 0.5 * (jGrid[k]! + jGrid[k - 1]! + directSrc[k]! + directSrc[k - 1]!);
        iUp[m]![k - 1] = iUp[m]![k]! * e + src * (1 - e);
      }
    }
    let maxDiff = 0;
    for (let k = 0; k <= nz; k++) {
      let j = 0;
      for (let m = 0; m < nMu; m++) {
        j += 0.5 * GL8_W[m]! * (iDown[m]![k]! + iUp[m]![k]!);
      }
      maxDiff = Math.max(maxDiff, Math.abs(j - jGrid[k]!));
      jGrid[k] = j;
    }
    if (maxDiff < 1e-7) break;
  }
  return {
    jAt: (frac: number) => jGrid[Math.round(frac * nz)]!,
    jTop: jGrid[0]!,
    jMid: jGrid[nz >> 1]!,
    jBot: jGrid[nz]!,
  };
}

function evalClosureCases(cases: readonly [number, number, number, number, number][]) {
  const code = closureWgsl + `
@group(0) @binding(0) var<storage, read> req: array<vec4f>;
@group(0) @binding(1) var<storage, read> viewC: array<f32>;
@group(0) @binding(2) var<storage, read_write> res: array<vec4f>;
@compute @workgroup_size(1) fn evalCases(@builtin(global_invocation_id) gid: vec3u) {
  let c = req[gid.x];
  let mv = viewC[gid.x];
  let depth = c.x;
  let total = c.y;
  let mu0 = c.z;
  let albedo = c.w;
  res[gid.x] = vec4f(
    cloudEddington(depth, total, mu0),
    cloudGroundBounce(depth, total, mu0, albedo, mv),
    cloudSkyDiffuse(depth, total, albedo, mv),
    cloudMeanTrans(depth),
  );
}`;
  const req = new Float32Array(cases.length * 4);
  const viewC = new Float32Array(cases.length);
  cases.forEach((c, i) => {
    req.set([c[0], c[1], c[2], c[3]], i * 4);
    viewC[i] = c[4];
  });
  const out = new Float32Array(cases.length * 4);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('evalCases', cases.length, {
    0: { 0: req, 1: viewC, 2: out },
  });
  return cases.map((_, i) => ({
    edd: out[i * 4]!,
    bounce: out[i * 4 + 1]!,
    sky: out[i * 4 + 2]!,
    meanT: out[i * 4 + 3]!,
  }));
}

it('matches exact two-stream limits, energy conservation and 16-stream DISORT diffuse closure', () => {
  const cases: [number, number, number, number, number][] = [
    [0, 0, 0.7, 0.25, 0],
    [0, 5, 0.7, 0.0, 0],
    [5, 5, 0.7, 0.0, 0],
    [50, 50, 0.7, 0.05, 0],
    [2.5, 5, 0.7, 0.999, 0],
    [0, 0.5, 0.6, 0.3, 0],
    [0.25, 0.5, 0.6, 0.3, 0],
    [0.5, 0.5, 0.6, 0.3, 0],
    [0, 4.0, 0.6, 0.3, 0],
    [2.0, 4.0, 0.6, 0.3, 0],
    [4.0, 4.0, 0.6, 0.3, 0],
    [0, 12.0, 0.8, 0.8, 0],
    [6.0, 12.0, 0.8, 0.8, 0],
    [12.0, 12.0, 0.8, 0.8, 0],
    [0, 0.5, 0.6, 0.0, -1],
    [0.5, 0.5, 0.6, 0.0, 1],
  ];
  const got = evalClosureCases(cases);

  expect(got[0]!.bounce).toBeCloseTo(0.25 * 0.7 / (2 * Math.PI), 6);
  expect(got[0]!.sky).toBeCloseTo(0.625, 6);

  expect(got[1]!.bounce).toBe(0);
  expect(got[2]!.bounce).toBe(0);

  expect(got[3]!.sky).toBeLessThan(0.02);
  expect(got[3]!.sky).toBeGreaterThan(0.01);

  expect(got[4]!.sky).toBeCloseTo(1.0, 2);

  expect(got[14]!.sky + got[15]!.sky).toBeCloseTo(1.0, 5);
  expect(got[14]!.sky).toBeCloseTo(0.5 / (0.5 + 4 / 3), 5);
  expect(got[15]!.sky).toBeCloseTo((4 / 3) / (0.5 + 4 / 3), 5);

  for (const total of [0.5, 2.0, 10.0]) {
    for (const mu0 of [0.25, 0.75]) {
      const top = evalClosureCases([[0, total, mu0, 0.999, 0]])[0]!;
      const e = Math.exp(-total / mu0);
      const trans0 = mu0 * (mu0 * (1 - e) + (2 / 3) * (1 + e)) / (total + 4 / 3);
      const fUpBlack = mu0 - trans0;
      const fUpBounce = 2 * Math.PI * top.bounce;
      expect(fUpBlack + fUpBounce).toBeCloseTo(mu0, 2);
    }
  }

  const skyPairs: { idx: number; frac: number; total: number; albedo: number }[] = [
    { idx: 5, frac: 0, total: 0.5, albedo: 0.3 },
    { idx: 6, frac: 0.5, total: 0.5, albedo: 0.3 },
    { idx: 7, frac: 1, total: 0.5, albedo: 0.3 },
    { idx: 8, frac: 0, total: 4.0, albedo: 0.3 },
    { idx: 9, frac: 0.5, total: 4.0, albedo: 0.3 },
    { idx: 10, frac: 1, total: 4.0, albedo: 0.3 },
    { idx: 11, frac: 0, total: 12.0, albedo: 0.8 },
    { idx: 12, frac: 0.5, total: 12.0, albedo: 0.8 },
    { idx: 13, frac: 1, total: 12.0, albedo: 0.8 },
  ];
  for (const p of skyPairs) {
    const ref = solveDisortConservative(p.total, p.albedo, 1.0, 0.6, 0);
    expect(Math.abs(got[p.idx]!.sky - ref.jAt(p.frac))).toBeLessThan(0.08);
  }

  const disortBlack = solveDisortConservative(4.0, 0.0, 0.0, 0.6, 1.0);
  const disortGround = solveDisortConservative(4.0, 0.3, 0.0, 0.6, 1.0);
  const refBounceMid = disortGround.jMid - disortBlack.jMid;
  expect(Math.abs(got[9]!.bounce - refBounceMid)).toBeLessThan(0.015);
  expect(got[13]!.bounce).toBeGreaterThan(got[10]!.bounce * 2.5);
});

it('recovers exact homogeneous mixed air+cloud RTE integral independent of substep count', () => {
  const code = closureWgsl + `
@group(0) @binding(0) var<storage, read> cfg: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn stepCompare(@builtin(global_invocation_id) gid: vec3u) {
  let wAirTot = cfg[0];
  let jAir = cfg[1];
  let dCloudTot = cfg[2].x;
  let jCloud = cfg[3];
  let steps = u32(cfg[2].y + 0.5);
  let fSteps = f32(steps);
  let wAir = wAirTot / fSteps;
  let dd = dCloudTot / fSteps;
  var leftAir = vec4f(1.0);
  var tc = 0.0;
  var acc = vec4f(0.0);
  for (var i = 0u; i < steps; i++) {
    let tcl = exp(-tc);
    let mt = cloudMeanTrans4(wAir + vec4f(dd));
    acc += leftAir * tcl * (jAir * (wAir / max(wAirTot, vec4f(1e-12))) + jCloud * (dd / max(dCloudTot, 1e-12))) * mt;
    leftAir *= exp(-wAir);
    tc += dd;
  }
  out[gid.x] = acc;
}`;
  const runSteps = (n: number) => {
    const cfg = new Float32Array([
      0.8, 0.4, 0.15, 0.05,
      12.0, 8.0, 4.0, 2.0,
      1.6, n, 0, 0,
      30.0, 28.0, 25.0, 22.0,
    ]);
    const out = new Float32Array(4);
    new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('stepCompare', 1, {
      0: { 0: cfg, 1: out },
    });
    return [...out];
  };
  const single = runSteps(1);
  const fine = runSteps(128);
  for (let b = 0; b < 4; b++) {
    expect(Math.abs(single[b]! - fine[b]!) / fine[b]!).toBeLessThan(1e-5);
  }
});

it('recovers exact clear-sky mean intensity from two-hemisphere J and H moments at zero cloud depth', () => {
  const code = closureWgsl + `
@group(0) @binding(0) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn checkSkyJH() {
  let albedo = vec4f(0.05, 0.15, 0.35, 0.80);
  let iDown = vec4f(47.0, 39.0, 20.0, 13.0);
  let gndSun = vec4f(1200.0, 1480.0, 1460.0, 1380.0);
  let mu0 = 0.866;
  let upAirExtra = vec4f(70.0, 60.0, 30.0, 20.0);
  let iUp = albedo * iDown + albedo * gndSun * (mu0 / CLOUD_CLOSURE_PI) + upAirExtra;
  let skyJ = 0.5 * (iDown + iUp);
  let skyH = 0.25 * (iDown - iUp);
  let recDown = cloudSkyDownFromJH4(skyJ, skyH);
  let recUpAir = cloudSkyUpAir4(skyJ, skyH, gndSun, mu0, albedo);
  let thinTotal = recDown * cloudSkyDiffuse4(0.0, 0.0, albedo, 0.0)
    + recUpAir * cloudSubAirDiffuse(0.0, 0.0, 0.0)
    + gndSun * cloudGroundBounce4(0.0, 0.0, mu0, albedo, 0.0);
  out[0] = recDown - iDown;
  out[1] = thinTotal - skyJ;
}`;
  const out = new Float32Array(8);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('checkSkyJH', 1, { 0: { 0: out } });
  for (let i = 0; i < 8; i++) {
    expect(Math.abs(out[i]!)).toBeLessThan(1e-3);
  }
});
