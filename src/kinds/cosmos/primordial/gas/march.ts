import { BoundedMap } from '../../../../core/memory/cache';
import { succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { LightScene } from '../../../../engine/render/picture/contract';
import { FRONT, fronts } from '../core';
import { look } from '../view-blocks';
import { gasBlock, softenFront } from './clouds';
import { boxWidthM, siteFromGasRecord, type PrimordialGasRecord } from './record';
import { VIEW_FLOATS } from './view';

export interface SolvedGasVolume {
  readonly record: PrimordialGasRecord;
  readonly cells: number;
  readonly gas: Float32Array;
  readonly front: Float32Array;
  readonly meanFrontBox: number;
  readonly maxFrontBox: number;
}

const GAS_VOLUME_CACHE = new BoundedMap<string, SolvedGasVolume>(8);

export function solveGasVolume(record: PrimordialGasRecord, maxCells?: number): SolvedGasVolume {
  const block = record.block;
  const cells = block.even !== undefined ? 8 : Math.min(block.cells, maxCells ?? block.cells);
  const key = `${record.address}|${record.seed}|${record.redshift.toFixed(3)}|${cells}|${record.ionising.seed}|${record.ionising.photonsPerS.toExponential(2)}`;
  return GAS_VOLUME_CACHE.getOrMake(key, () => {
    let gas: Float32Array;
    if (block.even !== undefined) {
      gas = new Float32Array(cells ** 3).fill(block.even);
    } else {
      gas = gasBlock(record.seed, block.centreMpc!, block.acrossMpc!, block.level!, record.redshift, cells, block.sub ?? 2);
    }
    let front = Float32Array.from(fronts(siteFromGasRecord(record), gas, cells, 0, FRONT.a));
    if (record.ionising.widen) {
      for (let i = 0; i < front.length; i++) front[i] = Math.max(front[i]!, record.ionising.widen);
    }
    if (record.ionising.soften) {
      front = softenFront(front, record.ionising.soften);
    }
    if (block.thin) {
      const [scaleFactor, cap] = block.thin;
      const scaled = new Float32Array(gas.length);
      for (let i = 0; i < gas.length; i++) scaled[i] = scaleFactor * Math.min(gas[i]!, cap);
      gas = scaled;
    }
    let sum = 0;
    let maxFront = 0;
    for (let i = 0; i < front.length; i++) {
      const f = front[i]!;
      sum += f;
      if (f > maxFront) maxFront = f;
    }
    return {
      record,
      cells,
      gas,
      front,
      meanFrontBox: sum / Math.max(1, front.length),
      maxFrontBox: maxFront,
    };
  });
}

// source: cloud/early-universe glow_view.py (_march), gas/clouds.wgsl array<View, 3>.
export function packGasMarches(
  record: PrimordialGasRecord,
  solved: SolvedGasVolume,
  width: number,
  height: number,
  options: { readonly stepScale?: number; readonly firstRow?: number; readonly hasBehind?: boolean } = {},
): Float32Array<ArrayBuffer> {
  const out = new Float32Array(3 * VIEW_FLOATS);
  const [right, up, ahead] = look(record.eyeBox, record.lookAtBox);
  const stepScale = options.stepScale ?? 1;
  const firstRow = options.firstRow ?? 0;
  const hasBehind = options.hasBehind ? 1 : 0;
  const count = Math.min(3, record.marches.length);
  for (let m = 0; m < count; m++) {
    const layer = record.marches[m]!;
    const core = layer.core ?? record.ionising.core ?? [0, 0, 0, 0, 0];
    const threads = layer.threads ?? record.ionising.threads;
    const steps = Math.max(24, Math.round(layer.steps * stepScale));
    out.set([
      record.eyeBox[0], record.eyeBox[1], record.eyeBox[2], steps,
      right[0], right[1], right[2], width,
      up[0], up[1], up[2], height,
      ahead[0], ahead[1], ahead[2], record.tanHalfFov,
      0.5, 0.5, 0.5, layer.seed ?? record.ionising.seed,
      threads[0], threads[1], layer.far, layer.soft,
      core[0], core[1], core[2], core[3],
      core[4], layer.fall ?? 0, layer.reach ?? 0, firstRow,
      layer.ionised[0], layer.ionised[1], layer.ionised[2], solved.cells,
      layer.neutral[0], layer.neutral[1], layer.neutral[2], layer.share ?? 1,
      layer.rim[0], layer.rim[1], layer.rim[2], layer.bare ? 0 : 1,
      layer.dims[0], layer.dims[1], layer.dims[2], m === 0 ? hasBehind : 0,
    ], m * VIEW_FLOATS);
  }
  return out;
}

export function addGasRecordToScene(
  scene: LightScene,
  record: PrimordialGasRecord,
  distanceM: number,
  options: { readonly stepScale?: number; readonly maxCells?: number; readonly radianceScaleWm2Sr?: number } = {},
): Answer<SolvedGasVolume> {
  const solved = solveGasVolume(record, options.maxCells);
  const widthM = boxWidthM(record);
  const centreDistM = Math.max(widthM * 0.65, distanceM);
  const scaleWm2Sr = options.radianceScaleWm2Sr ?? 1e-6;
  const emitterId = scene.emitterId(record.address);
  const frontRadiusM = Math.max(widthM * 0.04, Math.min(widthM * 0.48, solved.meanFrontBox * widthM));
  const outerRadiusM = Math.max(frontRadiusM * 1.15, widthM * 0.5);
  const firstMarch = record.marches[0];

  if (firstMarch) {
    const share = firstMarch.share ?? 1;
    const invIonPath = 1 / Math.max(1e18, 2 * frontRadiusM);
    const invOutPath = 1 / Math.max(1e18, 2 * outerRadiusM);
    const ionEm = firstMarch.ionised.map(v => v * share * scaleWm2Sr * invIonPath) as [number, number, number];
    const rimEm = firstMarch.rim.map(v => v * share * scaleWm2Sr * 0.35 * invIonPath) as [number, number, number];
    const neuEm = firstMarch.neutral.map(v => v * share * scaleWm2Sr * invOutPath) as [number, number, number];
    const neuExt = firstMarch.dims.map(v => v * 0.4 * invOutPath) as [number, number, number];

    scene.add({
      kind: 'volume',
      address: `${record.address}/ionised`,
      emitterId,
      shape: { type: 'sphere', centreM: [0, 0, centreDistM], radiusM: frontRadiusM },
      emissionWm3Sr: [ionEm[0] + rimEm[0], ionEm[1] + rimEm[1], ionEm[2] + rimEm[2]],
      extinctionPerM: [0, 0, 0],
      scatteringWm3Sr: [0, 0, 0],
    });

    if (neuEm[0] + neuEm[1] + neuEm[2] > 0 || neuExt[0] + neuExt[1] + neuExt[2] > 0) {
      scene.add({
        kind: 'volume',
        address: `${record.address}/neutral`,
        emitterId,
        shape: { type: 'sphere', centreM: [0, 0, centreDistM], radiusM: outerRadiusM },
        emissionWm3Sr: neuEm,
        extinctionPerM: neuExt,
        scatteringWm3Sr: [0, 0, 0],
      });
    }
  }

  for (let i = 0; i < record.points.length; i++) {
    const pt = record.points[i]!;
    const offsetX = (pt[0]! - 0.5) * widthM * 0.5;
    const offsetY = (0.5 - pt[1]!) * widthM * 0.5;
    scene.add({
      kind: 'point',
      address: `${record.address}/source-${i}`,
      emitterId,
      centreM: [offsetX, offsetY, centreDistM],
      radiusM: 0,
      irradianceWm2: [pt[2]! * scaleWm2Sr * 1e-4, pt[3]! * scaleWm2Sr * 1e-4, pt[4]! * scaleWm2Sr * 1e-4],
      transparent: true,
    });
  }

  return succeeded(solved);
}
