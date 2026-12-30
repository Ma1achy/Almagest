import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { able as hasNative, runNative } from '../../../../helpers/native';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../../src/core/physics/frames/coordinates';
import { FlatView } from '../../../../../../src/engine/render/debug-picture/view';
import {
  VOLUME_FLAG_MULTI_SCATTER,
  VOLUME_FLAG_SELF_SHADOW,
  VOLUME_FLAG_SPHERE_GROUND,
  VOLUME_LIGHT_STRIDE,
  volumeTiles,
  type VolumeBoundRecord,
  type VolumeSpace,
} from '../../../../../../src/engine/render/volume/march';
import { volumeCode, volumeSweepCode } from '../../../../../../src/engine/render/volume/march/shader';
import { valueOf } from '../../../../names/value';

const slabMedium = `
@group(0) @binding(9) var<storage, read> slabParams: array<vec4f>;
fn volumeMedium(pointM: vec3f, _footM: f32, boundIndex: u32) -> VolumeMedium {
  let b = volumeBounds[boundIndex];
  let p = slabParams[b.recordFirst];
  let q = slabParams[b.recordFirst + 1u];
  let r = slabParams[b.recordFirst + 2u];
  var m: VolumeMedium;
  m.extinctionPerM = vec3f(0.0);
  m.scatteringPerM = vec3f(0.0);
  m.emissionPerM = vec3f(0.0);
  m.phaseG = q.x;
  m.phaseBackG = q.y;
  m.phaseBackWeight = q.z;
  m.stepHintM = 0.0;
  m.roughness = q.w;
  m.surfaceNormal = vec3f(0.0);
  m.iceShare = 0.0;
  m.rainShare = 0.0;
  m.sunVisible = 1.0;
  if (pointM.z < p.x) {
    m.stepHintM = p.x - pointM.z;
    return m;
  }
  if (pointM.z > p.y) {
    m.stepHintM = pointM.z - p.y;
    return m;
  }
  m.extinctionPerM = vec3f(p.z);
  m.scatteringPerM = vec3f(p.w);
  m.emissionPerM = r.xyz;
  return m;
}
`;

const frame = childFrame(universeFrame(), { id: 'volume-test', kind: 'body', unitPc: PC_PER_KM / 1000 });

function runRay(
  volume: VolumeBoundRecord,
  eyeM: [number, number, number],
  rayDir: [number, number, number],
  limitM = 1e30,
  runSweep = false,
) {
  const view = new FlatView();
  view.rows.next();
  const lenD = Math.hypot(rayDir[0], rayDir[1], rayDir[2]) || 1;
  const back: [number, number, number] = [-rayDir[0] / lenD, -rayDir[1] / lenD, -rayDir[2] / lenD];
  view.rows.floats.set([...eyeM, 2 / 16, 0, 0, 0, -2 / 16, 1, 0, 0, 16, 0, 1, 0, 1, ...back, 0]);
  const space: VolumeSpace = { cell: [0, 0, 0], frame, volumes: [volume] };
  const tiled = valueOf(volumeTiles([space], view, 16, 16, 1, 16, 1e7));
  const extra0 = tiled.extras[0] ?? new Float32Array(12);
  if (runSweep && volume.lightGrid && tiled.boundCount > 0) {
    const g = volume.lightGrid;
    const sweepCode = volumeSweepCode(slabMedium);
    const sweepExec = new WgslExec(new WgslParser().parse(sweepCode));
    const uniform = new Uint32Array(4);
    for (let pass = 0; pass < 2; pass++) {
      for (let k = 0; k < g.nz; k++) {
        const iz = pass === 0 ? g.nz - 1 - k : k;
        uniform.set([0, 0, iz, pass]);
        sweepExec.dispatchWorkgroups('sweepLightPlane', [Math.ceil(g.nx / 8), Math.ceil(g.ny / 8), 1], {
          0: {
            4: tiled.data[0]!, 5: tiled.data[1]!, 6: tiled.data[2]!, 7: tiled.data[3]!, 8: tiled.data[4]!,
            9: extra0, 14: uniform, 15: tiled.data[4]!,
          },
        });
      }
    }
  }
  const code = volumeCode(slabMedium) + `
@group(0) @binding(14) var<storage, read_write> probeOut: array<vec4f>;
@compute @workgroup_size(1) fn probeRay() {
  let r = marchVolume(0u, normalize(vec3f(${rayDir[0]}, ${rayDir[1]}, ${rayDir[2]})), 0.01, 0.5, ${limitM});
  probeOut[0] = vec4f(r.light, r.firstM);
  probeOut[1] = vec4f(r.transmission, f32(r.steps));
  probeOut[2] = vec4f(f32(r.mediumReads), f32(r.lightReads), f32(r.shadowSteps), 0.0);
}`;
  const out = new Float32Array(12);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('probeRay', 1, {
    0: {
      4: tiled.data[0]!, 5: tiled.data[1]!, 6: tiled.data[2]!, 7: tiled.data[3]!, 8: tiled.data[4]!,
      9: extra0, 14: out,
    },
  });
  return {
    light: [out[0]!, out[1]!, out[2]!] as [number, number, number],
    firstM: out[3]!,
    transmission: [out[4]!, out[5]!, out[6]!] as [number, number, number],
    steps: out[7]!,
    mediumReads: out[8]!,
    lightReads: out[9]!,
    shadowSteps: out[10]!,
  };
}

it('integrates pure emission with zero extinction analytically and skips empty space', () => {
  const slab = new Float32Array([
    10, 30, 0, 0,
    0, 0, 0, 0,
    0.5, 0.2, 0.1, 0,
  ]);
  const vol: VolumeBoundRecord = {
    leastM: [-50, -50, 0], sizeM: [100, 100, 100],
    maxExtinctionPerM: 0, maxEmissionPerM: 0.5, minStepM: 0.4,
    up: [0, 0, 1], surfaceM: 0, recordFirst: 0, recordCount: 1,
    lamps: [], flags: 0, maxSteps: 256, extras: [slab],
  };
  const hit = runRay(vol, [0, 0, 120], [0, 0, -1]);
  expect(hit.transmission).toEqual([1, 1, 1]);
  expect(hit.light[0]).toBeCloseTo(10, 0);
  expect(Math.abs(hit.light[0] - 10)).toBeLessThan(0.25);
  expect(Math.abs(hit.light[1] - 4)).toBeLessThan(0.15);
  expect(Math.abs(hit.light[2] - 2)).toBeLessThan(0.1);
  expect(hit.lightReads).toBe(0);
  expect(hit.shadowSteps).toBe(0);

  const empty = runRay({ ...vol, maxEmissionPerM: 0 }, [0, 0, 120], [0, 0, -1]);
  expect(empty.steps).toBe(0);
  expect(empty.mediumReads).toBe(0);
});

it('sweeps coarse light, takes local shadow steps, shades sunlit above dark base, and clips at surface', () => {
  const slab = new Float32Array([
    0, 100, 0.40, 0.40,
    0.84, -0.3, 0.2, 1.0,
    0, 0, 0, 0,
  ]);
  const grid = {
    originM: [-50, -50, 0] as [number, number, number],
    axisX: [1, 0, 0] as [number, number, number],
    axisY: [0, 1, 0] as [number, number, number],
    axisZ: [0, 0, 1] as [number, number, number],
    sizeM: [100, 100, 100] as [number, number, number],
    nx: 4, ny: 4, nz: 4, surfaceM: 0, baseM: 0,
    skyNmgy: [0.3, 0.5, 0.9] as [number, number, number],
    groundNmgy: [0.1, 0.1, 0.1] as [number, number, number],
    localReachM: 30,
  };
  const sunLen = Math.hypot(0.55, 0.3, 0.78);
  const vol: VolumeBoundRecord = {
    leastM: [-50, -50, 0], sizeM: [100, 100, 100],
    maxExtinctionPerM: 0.40, maxEmissionPerM: 0, minStepM: 8,
    up: [0, 0, 1], surfaceM: 0, recordFirst: 0, recordCount: 1,
    lamps: [{ direction: [0.55 / sunLen, 0.3 / sunLen, 0.78 / sunLen], angularRadiusRad: 0.0046, fluxNmgy: [3.2, 3.1, 3.0], kind: 0 }],
    lightGrid: grid,
    flags: VOLUME_FLAG_SELF_SHADOW | VOLUME_FLAG_MULTI_SCATTER,
    maxSteps: 128, extras: [slab],
  };
  const fromTop = runRay(vol, [0, 0, 180], [0, 0, -1], 1e30, true);
  const fromBelow = runRay(vol, [0, 0, -80], [0, 0, 1], 1e30, true);
  expect(fromTop.light[0]).toBeGreaterThan(fromBelow.light[0] * 1.5);
  expect(fromTop.transmission[0]).toBeLessThan(0.01);
  expect(fromTop.shadowSteps).toBeGreaterThan(0);
  expect(fromTop.lightReads).toBeGreaterThan(0);

  const thinVol: VolumeBoundRecord = {
    ...vol,
    maxExtinctionPerM: 0.045,
    extras: [new Float32Array([0, 100, 0.045, 0.045, 0.84, -0.3, 0.2, 1.0, 0, 0, 0, 0])],
  };
  const fullThin = runRay(thinVol, [0, 0, 180], [0, 0, -1], 1e30, true);
  const clipped = runRay(thinVol, [0, 0, 180], [0, 0, -1], 130, true);
  expect(fullThin.transmission[0]).toBeCloseTo(Math.exp(-4.5), 2);
  expect(clipped.transmission[0]).toBeGreaterThan(fullThin.transmission[0]);
  expect(clipped.transmission[0]).toBeCloseTo(Math.exp(-2.25), 1);

  const radiusM = 1e6;
  const sphereVol: VolumeBoundRecord = {
    ...vol,
    leastM: [-50, -50, radiusM],
    lightGrid: undefined,
    flags: VOLUME_FLAG_SPHERE_GROUND,
    surfaceM: radiusM,
    extras: [new Float32Array([radiusM, radiusM + 100, 0.045, 0.045, 0.84, 0, 0, 0, 0, 0, 0, 0])],
  };
  const orbit = runRay(sphereVol, [0, 0, radiusM + 200], [0, 0, -1]);
  expect(orbit.firstM).toBeCloseTo(100, 1);
  expect(orbit.transmission[0]).toBeCloseTo(Math.exp(-4.5), 1);

  const secondVol: VolumeBoundRecord = {
    ...vol,
    leastM: [-50, -50, 120],
    sizeM: [100, 100, 40],
    lightGrid: undefined,
    flags: 0,
    maxEmissionPerM: 0.5,
    maxExtinctionPerM: 0,
    extras: [new Float32Array([120, 160, 0, 0, 0, 0, 0, 0, 0.25, 0.5, 0.75, 0])],
  };
  const multiView = new FlatView();
  multiView.rows.next();
  multiView.rows.floats.set([0, 0, 260, 2 / 16, 0, 0, 0, -2 / 16, 1, 0, 0, 16, 0, 1, 0, 1, 0, 0, 1, 0]);
  const multiSpace: VolumeSpace = { cell: [0, 0, 0], frame, volumes: [vol, secondVol] };
  const multiTiled = valueOf(volumeTiles([multiSpace], multiView, 16, 16, 1, 16, 1e7));
  expect(multiTiled.boundCount).toBe(2);
  const multiCode = volumeCode(slabMedium) + `
@group(0) @binding(14) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn probeSecond() {
  let r = marchVolume(1u, vec3f(0.0, 0.0, -1.0), 0.01, 0.5, 1e30);
  out[0] = vec4f(r.light, r.transmission.x);
}`;
  const multiOut = new Float32Array(4);
  new WgslExec(new WgslParser().parse(multiCode)).dispatchWorkgroups('probeSecond', 1, {
    0: {
      4: multiTiled.data[0]!, 5: multiTiled.data[1]!, 6: multiTiled.data[2]!, 7: multiTiled.data[3]!, 8: multiTiled.data[4]!,
      9: multiTiled.extras[0]!, 14: multiOut,
    },
  });
  expect(multiOut[0]!).toBeCloseTo(10, 0);
  expect(multiOut[2]!).toBeCloseTo(30, 0);
});

it('keeps volBillow continuous across cell boundaries and rejects oversized tile buffers', () => {
  const view = new FlatView();
  view.rows.next();
  view.rows.floats.set([0, 0, 200, 2 / 16, 0, 0, 0, -2 / 16, 1, 0, 0, 16, 0, 1, 0, 1, 0, 0, 1, 0]);
  const vol: VolumeBoundRecord = {
    leastM: [-50, -50, 0], sizeM: [100, 100, 100],
    maxExtinctionPerM: 0.01, maxEmissionPerM: 0, minStepM: 10,
    up: [0, 0, 1], surfaceM: 0, recordFirst: 0, recordCount: 1,
    lamps: [], flags: 0, maxSteps: 32,
  };
  const space: VolumeSpace = { cell: [0, 0, 0], frame, volumes: [vol] };
  expect(volumeTiles([space], view, 16, 16, 1, 16, 8).ok).toBe(false);
  expect(VOLUME_LIGHT_STRIDE).toBe(6);

  const code = volumeCode(slabMedium) + `
@group(0) @binding(14) var<storage, read_write> seamOut: array<f32>;
@compute @workgroup_size(1) fn checkSeam() {
  seamOut[0] = volBillow(vec3f(1.4999, 2.3, -0.7), 42u);
  seamOut[1] = volBillow(vec3f(1.5001, 2.3, -0.7), 42u);
  seamOut[2] = volBillow(vec3f(1.9999, 0.5, 3.1), 42u);
  seamOut[3] = volBillow(vec3f(2.0001, 0.5, 3.1), 42u);
}`;
  const out = new Float32Array(4);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('checkSeam', 1, { 0: { 14: out } });
  expect(Math.abs(out[0]! - out[1]!)).toBeLessThan(0.01);
  expect(Math.abs(out[2]! - out[3]!)).toBeLessThan(0.01);
});

it('conserves energy and matches Eddington slab reflectance at optical depths 10, 20 and 50', () => {
  // source: Twomey (1977) two-stream conservative slab reflectance for g = 0.86, overhead sun, black ground: 0.41 / 0.58 / 0.78.
  const expected = [
    { tau: 10, refl: 0.41, tol: 0.06 },
    { tau: 20, refl: 0.58, tol: 0.06 },
    { tau: 50, refl: 0.78, tol: 0.06 },
  ];
  const nMu = 12;
  const mus = Array.from({ length: nMu }, (_, i) => (i + 0.5) / nMu);
  const weights = Array.from({ length: nMu }, () => 1 / nMu);
  const depthM = 1000;
  const fullCode = volumeCode(slabMedium);
  const startAt = fullCode.indexOf('const VOL_NO_GRID');
  const nativeBody = [
    fullCode.slice(fullCode.indexOf('const INV_FOUR_PI'), startAt),
    fullCode.slice(startAt),
  ].join('\n')
    .replace(/struct VolumeVertex\s*\{[\s\S]*?\}\s*@vertex\s+fn\s+volumeVertex[\s\S]*?\n\}/, '')
    .replace(/struct VolumePixel\s*\{[\s\S]*$/, '')
    .replace(/@group\(0\) @binding\(4\)/g, '@group(0) @binding(0)')
    .replace(/@group\(0\) @binding\(5\)/g, '@group(0) @binding(1)')
    .replace(/@group\(0\) @binding\(6\)/g, '@group(0) @binding(2)')
    .replace(/@group\(0\) @binding\(7\)/g, '@group(0) @binding(3)')
    .replace(/@group\(0\) @binding\(8\)/g, '@group(0) @binding(4)')
    .replace(/@group\(0\) @binding\(9\)/g, '@group(0) @binding(5)')
    .replace(/@group\(0\) @binding\(16\)/g, '@group(0) @binding(6)') + `
@group(0) @binding(7) var<storage, read> probeDirs: array<vec4f>;
@group(0) @binding(8) var<storage, read_write> probeOut: array<vec4f>;
@compute @workgroup_size(1) fn probeMany(@builtin(global_invocation_id) gid: vec3u) {
  let d = probeDirs[gid.x];
  let r = marchVolume(0u, normalize(d.xyz), 0.01, 0.5, 1e30);
  probeOut[gid.x] = vec4f(r.light, r.transmission.x);
}`;
  const sweepFull = volumeSweepCode(slabMedium);
  const sweepBody = sweepFull.slice(sweepFull.indexOf('const INV_FOUR_PI'))
    .replace(/struct SweepUniform\s*\{[\s\S]*?\}\s*@group\(0\) @binding\(14\)[^\n]*\n/, '')
    .replace(/@compute\s+@workgroup_size[\s\S]*$/, '')
    .replace(/@group\(0\) @binding\(8\) var<storage, read> volumeLightCells: array<vec4f>;\n/, '')
    .replace(/\bvolumeLightCells\b/g, 'sweepCells')
    .replace(/@group\(0\) @binding\(4\)/g, '@group(0) @binding(0)')
    .replace(/@group\(0\) @binding\(5\)/g, '@group(0) @binding(1)')
    .replace(/@group\(0\) @binding\(6\)/g, '@group(0) @binding(2)')
    .replace(/@group\(0\) @binding\(7\)/g, '@group(0) @binding(3)')
    .replace(/@group\(0\) @binding\(9\)/g, '@group(0) @binding(4)')
    .replace(/@group\(0\) @binding\(16\)/g, '@group(0) @binding(5)')
    .replace(/@group\(0\) @binding\(15\)/g, '@group(0) @binding(7)') + `
@group(0) @binding(6) var<storage, read> swCfg: array<u32>;
@compute @workgroup_size(1) fn sweepAll(@builtin(global_invocation_id) _gid: vec3u) {
  let nx = swCfg[0]; let ny = swCfg[1]; let nz = swCfg[2];
  for (var p = 0u; p < 2u; p++) {
    for (var k = 0u; k < nz; k++) {
      let iz = select(k, nz - 1u - k, p == 0u);
      for (var iy = 0u; iy < ny; iy++) {
        for (var ix = 0u; ix < nx; ix++) {
          sweepLightCell(0u, 0u, ix, iy, iz, p);
        }
      }
    }
  }
}`;
  const runSide = (vol: VolumeBoundRecord, eyeM: [number, number, number], dirs: readonly [number, number, number][]) => {
    if (!hasNative) return dirs.map(d => runRay(vol, eyeM, d, 1e30, true).light[0]);
    const view = new FlatView();
    view.rows.next();
    const backZ = eyeM[2] < 0 ? -1 : 1;
    view.rows.floats.set([...eyeM, 2 / 16, 0, 0, 0, -2 / 16, 1, 0, 0, 16, 0, 1, 0, 1, 0, 0, backZ, 0]);
    const tiled = valueOf(volumeTiles([{ cell: [0, 0, 0], frame, volumes: [vol] } as VolumeSpace], view, 16, 16, 1, 16, 1e7));
    if (vol.lightGrid) {
      const g = vol.lightGrid;
      const swept = runNative(sweepBody, [
        tiled.data[0]!, tiled.data[1]!, tiled.data[2]!, tiled.data[3]!,
        tiled.extras[0]!, tiled.airData, new Uint32Array([g.nx, g.ny, g.nz]), tiled.data[4]!,
      ], 1);
      tiled.data[4]!.set(swept);
    }
    const dirBuf = new Float32Array(dirs.length * 4);
    dirs.forEach((d, i) => dirBuf.set([d[0], d[1], d[2], 0], i * 4));
    const out = runNative(nativeBody, [
      tiled.data[0]!, tiled.data[1]!, tiled.data[2]!, tiled.data[3]!, tiled.data[4]!,
      tiled.extras[0]!, tiled.airData, dirBuf, new Float32Array(dirs.length * 4),
    ], dirs.length);
    return dirs.map((_, i) => out[i * 4]!);
  };
  for (const { tau, refl, tol } of expected) {
    const ext = tau / depthM;
    const slab = new Float32Array([
      0, depthM, ext, ext * 0.99998,
      0.86, 0.0, 0.0, 0.0,
      0, 0, 0, 0,
    ]);
    const vol: VolumeBoundRecord = {
      leastM: [-20000, -20000, 0], sizeM: [40000, 40000, depthM],
      maxExtinctionPerM: ext, maxEmissionPerM: 0, minStepM: 12,
      up: [0, 0, 1], surfaceM: 0, recordFirst: 0, recordCount: 1,
      lamps: [{ direction: [0, 0, 1], angularRadiusRad: 0.0046, fluxNmgy: [1, 1, 1], kind: 0 }],
      lightGrid: {
        originM: [-20000, -20000, 0],
        axisX: [1, 0, 0], axisY: [0, 1, 0], axisZ: [0, 0, 1],
        sizeM: [40000, 40000, depthM],
        nx: 4, ny: 4, nz: 24, surfaceM: 0, baseM: 0,
        skyNmgy: [0, 0, 0], groundNmgy: [0, 0, 0], localReachM: 0,
      },
      flags: VOLUME_FLAG_SELF_SHADOW | VOLUME_FLAG_MULTI_SCATTER,
      maxSteps: 260, extras: [slab],
    };
    const upDirs = mus.map(mu => [Math.sqrt(1 - mu * mu), 0, -mu] as [number, number, number]);
    const dnDirs = mus.map(mu => [Math.sqrt(1 - mu * mu), 0, mu] as [number, number, number]);
    const upVals = runSide(vol, [0, 0, depthM + 500], upDirs);
    const dnVals = runSide(vol, [0, 0, -500], dnDirs);
    let reflected = 0;
    let transmitted = 0;
    for (let i = 0; i < mus.length; i++) {
      reflected += 2 * Math.PI * weights[i]! * mus[i]! * upVals[i]!;
      transmitted += 2 * Math.PI * weights[i]! * mus[i]! * dnVals[i]!;
    }
    const direct = Math.exp(-tau);
    expect(Math.abs(reflected - refl)).toBeLessThan(tol);
    expect(reflected + transmitted + direct).toBeGreaterThan(0.92);
    expect(reflected + transmitted + direct).toBeLessThan(1.15);
  }
});
