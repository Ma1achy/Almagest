import { parsecM } from '../../../../../core/physics/constants';
import { failed, succeeded, type Result } from '../../../../../core/result';
import type { Answer, AnswerFault } from '../../../../../universe/address/faces';
import type { LightScene } from '../../../../../engine/render/picture/contract';
import type { YoungGalaxySceneRecord } from './record';
import { clusters, setUp, type Young } from './stars';
import { camera, depthTo, type Close } from './view';

const KILOPARSEC_M = parsecM * 1e3;

export interface PackedYoungGalaxy {
  readonly uniform: Float32Array<ArrayBuffer>;
  readonly points: Float32Array<ArrayBuffer>;
  readonly model: Young;
  readonly width: number;
  readonly height: number;
  readonly rmax: number;
  readonly zmax: number;
  readonly distKpc: number;
  readonly widthKpc: number;
}

// source: cloud/early-universe galaxy_view.py (render, add_points), gas/young/march.wgsl YoungView layout.
export function packYoungGalaxy(
  sceneRecord: YoungGalaxySceneRecord,
  width: number,
  height: number,
  options: { readonly steps?: number; readonly coarse?: number; readonly clusterCount?: number; readonly firstRow?: number; readonly fovDeg?: number } = {},
): Result<PackedYoungGalaxy, AnswerFault> {
  if (!(width > 0 && height > 0)) {
    return failed({ kind: 'outside-law', law: 'young-galaxy', says: 'Supply positive image dimensions.' });
  }
  const g = sceneRecord.galaxy;
  const model = setUp(g, options.coarse ?? 96, sceneRecord.afar);
  const rd = model.Rd;
  const aspect = width / height;
  const fovRad = (options.fovDeg ?? 26) * Math.PI / 180;
  const tanY = Math.tan(0.5 * fovRad);
  const widthKpc = sceneRecord.widthKpc ?? 10.5 * rd;
  const closeProxy: Close = {
    label: sceneRecord.label,
    words: sceneRecord.words,
    g,
    incl: sceneRecord.inclinationDeg,
    az: sceneRecord.azimuthDeg,
    width: widthKpc * (16 / 9) / aspect,
    exposure: sceneRecord.exposure,
    behind: sceneRecord.behind.map(row => [...row]),
  };
  const { eye, right, up, ahead, dist } = camera(closeProxy, rd);
  const rmax = 6 * rd;
  const zmax = Math.max(Math.min(6 * model.p[1]!, 2.4), 2.5 * model.p[6]! + 0.6) * rd;
  const steps = options.steps ?? 170;
  const expGain = sceneRecord.exposure;
  const E = model.E.map((e, i) => [
    e[0] * expGain,
    e[1] * expGain,
    e[2] * expGain,
    1 / model.nrm[i === 3 ? 4 : i]!,
  ]);
  const uniform = Float32Array.from([
    ...eye, steps,
    ...right, width,
    ...up, height,
    ...ahead, tanY,
    ...E.flat(),
    ...model.kap, 1 / model.nrm[3]!,
    model.J0[0] * expGain, model.J0[1] * expGain, model.J0[2] * expGain, rmax,
    model.p[0]!, model.p[1]!, model.p[2]!, model.p[3]!,
    model.p[4]!, model.p[5]!, model.p[6]!, model.p[7]!,
    model.p[8]!, model.p[9]!, model.p[10]!, model.p[11]!,
    model.p[12]!, zmax, 0.42 * rd, 0,
    options.firstRow ?? 0, 0, 0, 0,
    ...model.c.flatMap(q => [...q, 0, 0]),
  ]);
  new Uint32Array(uniform.buffer)[55] = model.seed >>> 0;

  const tanX = tanY * aspect;
  const pts = [...clusters(g, model, options.clusterCount ?? 900), [0, 0, 0, -1]];
  const packedPts: number[] = [];
  for (const q of pts) {
    const dx = q[0]! - eye[0];
    const dy = q[1]! - eye[1];
    const dz = q[2]! - eye[2];
    const zc = dx * ahead[0] + dy * ahead[1] + dz * ahead[2];
    if (!(zc > 0)) continue;
    const px = ((dx * right[0] + dy * right[1] + dz * right[2]) / zc / tanX + 1) * width * 0.5 - 0.5;
    const py = (1 - (dx * up[0] + dy * up[1] + dz * up[2]) / zc / tanY) * height * 0.5 - 0.5;
    const tau = depthTo(q, eye, model, zmax, rmax);
    const area = (2 * zc * tanY / height) ** 2;
    const isCore = q[3]! < 0;
    const r = (isCore ? model.nuc[0] : q[3]! * model.stars[0]) * Math.exp(-tau * model.kap[0] / model.kap[1]) / area * expGain;
    const gr = (isCore ? model.nuc[1] : q[3]! * model.stars[1]) * Math.exp(-tau) / area * expGain;
    const b = (isCore ? model.nuc[2] : q[3]! * model.stars[2]) * Math.exp(-tau * model.kap[2] / model.kap[1]) / area * expGain;
    packedPts.push(px, py, r, gr, b);
  }
  return succeeded({
    uniform,
    points: Float32Array.from(packedPts),
    model,
    width,
    height,
    rmax,
    zmax,
    distKpc: dist,
    widthKpc: 2 * dist * tanX,
  });
}

// source: cloud/early-universe galaxy_view.py (add_points).
export function splatYoungPoints(linearRgba: Float32Array, width: number, height: number, points: Float32Array): void {
  const count = Math.floor(points.length / 5);
  for (let i = 0; i < count; i++) {
    const px = points[5 * i]!;
    const py = points[5 * i + 1]!;
    const r = points[5 * i + 2]!;
    const g = points[5 * i + 3]!;
    const b = points[5 * i + 4]!;
    const x0 = Math.floor(px);
    const y0 = Math.floor(py);
    const fx = px - x0;
    const fy = py - y0;
    const taps: readonly [number, number, number][] = [
      [0, 0, (1 - fx) * (1 - fy)],
      [1, 0, fx * (1 - fy)],
      [0, 1, (1 - fx) * fy],
      [1, 1, fx * fy],
    ];
    for (const [dx, dy, w] of taps) {
      const ix = x0 + dx;
      const iy = y0 + dy;
      if (ix < 0 || ix >= width || iy < 0 || iy >= height) continue;
      const o = 4 * (iy * width + ix);
      linearRgba[o]! += r * w;
      linearRgba[o + 1]! += g * w;
      linearRgba[o + 2]! += b * w;
    }
  }
}

export function addYoungGalaxyToScene(
  scene: LightScene,
  sceneRecord: YoungGalaxySceneRecord,
  distanceM: number,
  options: { readonly steps?: number; readonly coarse?: number; readonly radianceScaleWm2Sr?: number } = {},
): Answer<Young> {
  const model = setUp(sceneRecord.galaxy, options.coarse ?? 32, sceneRecord.afar);
  const rd = model.Rd;
  const radiusM = Math.max(1e19, 3.6 * rd * KILOPARSEC_M);
  const centreDistM = Math.max(radiusM * 1.4, distanceM);
  const scaleWm2Sr = options.radianceScaleWm2Sr ?? 1e-5;
  const emitterId = scene.emitterId(sceneRecord.address);
  const eSum: [number, number, number] = [0, 0, 0];
  for (let m = 0; m < model.E.length; m++) {
    const e = model.E[m]!;
    eSum[0] += e[0] * sceneRecord.exposure;
    eSum[1] += e[1] * sceneRecord.exposure;
    eSum[2] += e[2] * sceneRecord.exposure;
  }
  const peak = Math.max(eSum[0], eSum[1], eSum[2], 1e-30);
  const invPath = 1 / (2 * radiusM);
  const areaKpc2 = Math.max(1e-3, 4 * Math.PI * rd * rd);
  const extScale = invPath * 0.4;

  scene.add({
    kind: 'volume',
    address: `${sceneRecord.address}/disc`,
    emitterId,
    shape: { type: 'sphere', centreM: [0, 0, centreDistM], radiusM },
    emissionWm3Sr: [
      (eSum[0] / peak) * scaleWm2Sr * invPath,
      (eSum[1] / peak) * scaleWm2Sr * invPath,
      (eSum[2] / peak) * scaleWm2Sr * invPath,
    ],
    extinctionPerM: [
      Math.min(4, model.kap[0] / areaKpc2) * extScale,
      Math.min(4, model.kap[1] / areaKpc2) * extScale,
      Math.min(4, model.kap[2] / areaKpc2) * extScale,
    ],
    scatteringWm3Sr: [
      (model.J0[0] * sceneRecord.exposure / peak) * scaleWm2Sr * 0.45 * invPath,
      (model.J0[1] * sceneRecord.exposure / peak) * scaleWm2Sr * 0.45 * invPath,
      (model.J0[2] * sceneRecord.exposure / peak) * scaleWm2Sr * 0.45 * invPath,
    ],
  });

  const sortedClumps = [...model.c].sort((a, b) => b[4]! - a[4]!).slice(0, 8);
  for (let i = 0; i < sortedClumps.length; i++) {
    const cl = sortedClumps[i]!;
    const cxM = cl[0]! * KILOPARSEC_M;
    const cyM = cl[1]! * KILOPARSEC_M;
    const czM = centreDistM + cl[2]! * KILOPARSEC_M;
    const clumpRadM = Math.max(1e18, cl[3]! * KILOPARSEC_M);
    const w = cl[4]!;
    scene.add({
      kind: 'point',
      address: `${sceneRecord.address}/clump-${i}`,
      emitterId,
      centreM: [cxM, cyM, czM],
      radiusM: clumpRadM,
      irradianceWm2: [
        w * (model.stars[0] * sceneRecord.exposure / peak) * scaleWm2Sr * 1e-4,
        w * (model.stars[1] * sceneRecord.exposure / peak) * scaleWm2Sr * 1e-4,
        w * (model.stars[2] * sceneRecord.exposure / peak) * scaleWm2Sr * 1e-4,
      ],
      transparent: true,
    });
  }

  return succeeded(model);
}
