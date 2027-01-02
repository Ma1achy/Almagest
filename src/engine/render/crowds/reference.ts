import { passingMost, passingStep, passingWithin } from './passing.twin';
import { smoothstep01 } from '../../../core/math/smooth';
import { coarser_share } from '../../run/level/share.twin';
import { thinned } from './thin.twin';
import type { FlatView } from '../debug-picture/view';
import {
  defaultCrowdView,
  hizPyramidLayout,
  type PackedHizLayout,
} from './pack';
import {
  CELL_VIS_CULLED,
  CELL_VIS_KEEP,
  CELL_VIS_NOT_READY,
  CELL_VIS_REPLACED,
  type CrowdCounts,
  type CrowdLodSpec,
  type CrowdSwitches,
  type CrowdSceneInput,
  type IndirectBucketDraw,
  type SurvivingInstance,
} from './types';

export interface ReferenceHiz {
  readonly layout: PackedHizLayout;
  readonly data: Float32Array;
}

export interface ReferenceCrowdResult {
  readonly counts: CrowdCounts;
  readonly draws: readonly IndirectBucketDraw[];
  readonly visible: readonly SurvivingInstance[];
}

export function buildReferenceHiz(
  depthInput: Float32Array,
  srcWidth: number,
  srcHeight: number,
  baseWidth = srcWidth,
  baseHeight = srcHeight,
): ReferenceHiz {
  const layout = hizPyramidLayout(baseWidth, baseHeight);
  const data = new Float32Array(layout.totalFloats);
  if (layout.levels === 0) return { layout, data };

  for (let y = 0; y < baseHeight; y++) {
    const sy = Math.min(srcHeight - 1, Math.floor((y * srcHeight) / baseHeight));
    const ey = Math.max(sy + 1, Math.min(srcHeight, Math.floor(((y + 1) * srcHeight) / baseHeight)));
    for (let x = 0; x < baseWidth; x++) {
      const sx = Math.min(srcWidth - 1, Math.floor((x * srcWidth) / baseWidth));
      const ex = Math.max(sx + 1, Math.min(srcWidth, Math.floor(((x + 1) * srcWidth) / baseWidth)));
      let farthest = 1;
      for (let py = sy; py < ey; py++) {
        const row = py * srcWidth;
        for (let px = sx; px < ex; px++) {
          const z = depthInput[row + px]!;
          if (z < farthest) farthest = z;
        }
      }
      data[y * baseWidth + x] = farthest;
    }
  }

  for (let lvl = 1; lvl < layout.levels; lvl++) {
    const sw = layout.mipWidths[lvl - 1]!;
    const sh = layout.mipHeights[lvl - 1]!;
    const dw = layout.mipWidths[lvl]!;
    const dh = layout.mipHeights[lvl]!;
    const srcOff = layout.mipOffsets[lvl - 1]!;
    const dstOff = layout.mipOffsets[lvl]!;
    for (let y = 0; y < dh; y++) {
      const sy = y * 2;
      const y1 = Math.min(sy + 1, sh - 1);
      const extraY = (sh & 1) !== 0 && y === dh - 1 && sy + 2 < sh;
      for (let x = 0; x < dw; x++) {
        const sx = x * 2;
        const x1 = Math.min(sx + 1, sw - 1);
        const extraX = (sw & 1) !== 0 && x === dw - 1 && sx + 2 < sw;
        let zMin = Math.min(
          data[srcOff + sy * sw + sx]!,
          data[srcOff + sy * sw + x1]!,
          data[srcOff + y1 * sw + sx]!,
          data[srcOff + y1 * sw + x1]!,
        );
        if (extraX) {
          const x2 = sx + 2;
          zMin = Math.min(zMin, data[srcOff + sy * sw + x2]!, data[srcOff + y1 * sw + x2]!);
        }
        if (extraY) {
          const y2 = sy + 2;
          zMin = Math.min(zMin, data[srcOff + y2 * sw + sx]!, data[srcOff + y2 * sw + x1]!);
        }
        if (extraX && extraY) {
          zMin = Math.min(zMin, data[srcOff + (sy + 2) * sw + (sx + 2)]!);
        }
        data[dstOff + y * dw + x] = zMin;
      }
    }
  }
  return { layout, data };
}

function cameraPositionOf(views: Float32Array, frameIndex: number, point: readonly [number, number, number]) {
  const o = frameIndex * 24;
  const rx = point[0] - (views[o]! + views[o + 4]!);
  const ry = point[1] - (views[o + 1]! + views[o + 5]!);
  const rz = point[2] - (views[o + 2]! + views[o + 6]!);
  const metres = views[o + 15]!;
  const camX = (views[o + 8]! * rx + views[o + 9]! * ry + views[o + 10]! * rz) * metres;
  const camY = (views[o + 12]! * rx + views[o + 13]! * ry + views[o + 14]! * rz) * metres;
  const depthM = (views[o + 19]! - (views[o + 16]! * rx + views[o + 17]! * ry + views[o + 18]! * rz)) * metres;
  return { camX, camY, depthM, focalPx: views[o + 11]!, nowS: views[o + 20]!, growS: views[o + 21]! };
}

function sphereOutsideView(
  camX: number,
  camY: number,
  depthM: number,
  radiusM: number,
  focalPx: number,
  width: number,
  height: number,
  nearM: number,
): boolean {
  if (depthM + radiusM <= nearM) return true;
  const scaleMax = Math.max(Math.abs(camX), Math.abs(camY), Math.abs(depthM), radiusM);
  if (!(scaleMax > 0)) return false;
  const inv = 1 / scaleMax;
  const sx = Math.abs(camX) * inv;
  const sy = Math.abs(camY) * inv;
  const sz = depthM * inv;
  const sr = radiusM * inv;
  const halfW = 0.5 * width;
  const halfH = 0.5 * height;
  const normX = Math.hypot(focalPx, halfW);
  const normY = Math.hypot(focalPx, halfH);
  if (sx * focalPx - halfW * sz > sr * normX) return true;
  if (sy * focalPx - halfH * sz > sr * normY) return true;
  return false;
}

function sphereOccludedByHiz(
  camX: number,
  camY: number,
  depthM: number,
  radiusM: number,
  focalPx: number,
  width: number,
  height: number,
  nearM: number,
  hiz: ReferenceHiz | undefined,
): boolean {
  if (!hiz || hiz.layout.levels === 0) return false;
  const nearDepthM = depthM - radiusM;
  if (nearDepthM <= nearM) return false;
  const farDepthM = depthM + radiusM;
  const halfW = 0.5 * width;
  const halfH = 0.5 * height;
  const leftDen = camX - radiusM < 0 ? nearDepthM : farDepthM;
  const rightDen = camX + radiusM < 0 ? farDepthM : nearDepthM;
  const topDen = camY - radiusM < 0 ? nearDepthM : farDepthM;
  const botDen = camY + radiusM < 0 ? farDepthM : nearDepthM;
  const uMin = halfW + focalPx * (camX - radiusM) / leftDen;
  const uMax = halfW + focalPx * (camX + radiusM) / rightDen;
  const vMin = halfH + focalPx * (camY - radiusM) / topDen;
  const vMax = halfH + focalPx * (camY + radiusM) / botDen;
  if (uMax < 0 || vMax < 0 || uMin >= width || vMin >= height) return false;

  const { baseWidth, baseHeight, levels, mipWidths, mipHeights, mipOffsets } = hiz.layout;
  const scaleX = baseWidth / width;
  const scaleY = baseHeight / height;
  const x0 = Math.max(0, Math.min(baseWidth - 1, Math.floor(uMin * scaleX)));
  const x1 = Math.max(0, Math.min(baseWidth - 1, Math.floor(uMax * scaleX)));
  const y0 = Math.max(0, Math.min(baseHeight - 1, Math.floor(vMin * scaleY)));
  const y1 = Math.max(0, Math.min(baseHeight - 1, Math.floor(vMax * scaleY)));

  for (let lvl = 0; lvl < levels; lvl++) {
    const mw = mipWidths[lvl]!;
    const mh = mipHeights[lvl]!;
    const tx0 = Math.min(mw - 1, x0 >> lvl);
    const tx1 = Math.min(mw - 1, x1 >> lvl);
    const ty0 = Math.min(mh - 1, y0 >> lvl);
    const ty1 = Math.min(mh - 1, y1 >> lvl);
    if ((tx1 - tx0 <= 1 && ty1 - ty0 <= 1) || lvl + 1 >= levels) {
      const base = mipOffsets[lvl]!;
      let farthest = 1;
      for (let ty = ty0; ty <= ty1; ty++) {
        const row = base + ty * mw;
        for (let tx = tx0; tx <= tx1; tx++) {
          const z = hiz.data[row + tx]!;
          if (z < farthest) farthest = z;
        }
      }
      const nearZ = Math.min(1, nearM / nearDepthM);
      return nearZ < farthest;
    }
  }
  return false;
}

export interface PickedLevel { readonly level: number; readonly begins: number; readonly ends: number }
export function pickLevels(lods: readonly CrowdLodSpec[], pxPerM: number, allowedPx: number, { lodSelect, levelsPass }: Pick<CrowdSwitches, 'lodSelect' | 'levelsPass'>, allowedM = 0, [from, to]: readonly [begins: number, ends: number] = [0, 1]): { readonly levels: readonly PickedLevel[]; readonly rough: boolean } {
  const ripeOf = (l: number) => { const lod = lods[l], ripe = lod?.resident ? lod.ripe ?? 1 : 0; return levelsPass ? ripe : Math.ceil(ripe); };
  const shareOf = (l: number) => { if (!l) return 1; if (!lodSelect) return 0; if (lods[l]!.errorM <= allowedM) return 1; const errorPx = lods[l]!.errorM * pxPerM; return levelsPass ? coarser_share(errorPx, allowedPx) : Number(errorPx <= allowedPx); };
  const shares = lods.map(() => 0), at = lods.map((_, l) => l);
  let begins = 0, rough = false;
  for (let l = lods.length - 1; l >= 0; l--) {
    const ends = shareOf(l);
    if (ends <= begins) continue;
    let left = ends - begins, last = -1;
    begins = ends;
    for (const other of [l, l - 1, ...at.slice(l + 1), ...at.slice(0, Math.max(0, l - 1)).reverse()]) {
      const takes = left * ripeOf(other);
      if (!(takes > 0)) continue;
      rough ||= other > l;
      shares[other]! += takes;
      left -= takes;
      last = other;
    }
    if (last >= 0) shares[last]! += left;
  }
  const levels: { level: number; end: number }[] = [];
  let end = 0;
  for (const l of [...at].reverse()) if (shares[l]! > 0) {
    end += shares[l]!;
    if (levels.length === passingMost()) levels.pop();
    levels.push({ level: l, end });
  }
  const begin = levelsPass ? passingStep(from) : 0, last = levelsPass ? passingStep(to) : passingStep(1);
  const steps = levels.map(({ end }, k) => passingWithin(k === levels.length - 1 ? 1 : end, begin, last));
  return { levels: levels.map(({ level }, k) => ({ level, begins: k ? steps[k - 1]! : begin, ends: steps[k]! })), rough };
}

export function evaluateReferenceCrowd(
  input: CrowdSceneInput,
  view: FlatView | undefined,
  focalPx: number,
  hiz?: ReferenceHiz,
  options: { readonly nowS?: number; readonly growS?: number } = {},
): ReferenceCrowdResult {
  const { width, height, nearM, targetErrorPx, minSizePx, switches, archetypes, cells, instances } = input;
  const views = view && view.rows.count > 0
    ? view.rows.floats
    : defaultCrowdView(width, height, focalPx, options.nowS ?? 0, options.growS ?? 1);

  const firstBucketOf: number[] = [];
  const flatBuckets: {
    readonly bucketIndex: number;
    readonly archetypeIndex: number;
    readonly lodIndex: number;
    readonly indexCount: number;
    readonly firstIndex: number;
    readonly baseVertex: number;
    readonly resident: boolean;
    readonly errorM: number;
  }[] = [];
  for (let a = 0; a < archetypes.length; a++) {
    firstBucketOf.push(flatBuckets.length);
    const arch = archetypes[a]!;
    for (let l = 0; l < arch.lods.length; l++) {
      const lod = arch.lods[l]!;
      flatBuckets.push({
        bucketIndex: flatBuckets.length,
        archetypeIndex: a,
        lodIndex: l,
        indexCount: lod.indexCount,
        firstIndex: lod.firstIndex,
        baseVertex: lod.baseVertex,
        resident: lod.resident,
        errorM: lod.errorM,
      });
    }
  }

  const cellState = new Uint8Array(cells.length);
  for (let c = 0; c < cells.length; c++) {
    const cell = cells[c]!;
    if (!cell.ready) { cellState[c] = CELL_VIS_NOT_READY; continue; }
    if (cell.replaced) { cellState[c] = CELL_VIS_REPLACED; continue; }
    if (!switches.hierarchicalCull) { cellState[c] = CELL_VIS_KEEP; continue; }
    const cam = cameraPositionOf(views, cell.frameIndex, cell.center);
    if (switches.frustumCull && sphereOutsideView(cam.camX, cam.camY, cam.depthM, cell.radiusM, cam.focalPx, width, height, nearM)) {
      cellState[c] = CELL_VIS_CULLED;
      continue;
    }
    const effDepth = Math.max(nearM, cam.depthM - cell.radiusM);
    const diamPx = 2 * (cell.radiusM / effDepth) * cam.focalPx;
    if (switches.sizeCull && !cell.keepPoint && diamPx < Math.max(minSizePx, cell.minPixelSize)) {
      cellState[c] = CELL_VIS_CULLED;
      continue;
    }
    if (switches.occlusionCull && sphereOccludedByHiz(cam.camX, cam.camY, cam.depthM, cell.radiusM, cam.focalPx, width, height, nearM, hiz)) {
      cellState[c] = CELL_VIS_CULLED;
      continue;
    }
    cellState[c] = CELL_VIS_KEEP;
  }

  const drawnBuckets = switches.levelsPass ? [...flatBuckets, ...flatBuckets] : flatBuckets;
  const perBucket: SurvivingInstance[][] = drawnBuckets.map(() => []);
  let sentInstances = 0;
  let drawnInstances = 0;
  let culledFrustum = 0;
  let culledSmall = 0;
  let culledOccluded = 0;
  let culledByCell = 0;
  let culledNotReady = 0;
  let culledReplaced = 0;
  let trianglesDrawn = 0;
  let lodFallbackCoarser = 0;
  const drawnByLod: [number, number, number, number] = [0, 0, 0, 0];

  for (let i = 0; i < instances.length; i++) {
    const inst = instances[i]!;
    sentInstances++;
    const vis = cellState[inst.cellIndex]!;
    if (vis === CELL_VIS_NOT_READY) { culledNotReady++; continue; }
    if (vis === CELL_VIS_REPLACED) { culledReplaced++; continue; }
    if (vis === CELL_VIS_CULLED) { culledByCell++; continue; }

    const cell = cells[inst.cellIndex]!;
    const viewBase = cell.frameIndex * 24;
    const nowS = views[viewBase + 20]!;
    const defaultGrowS = views[viewBase + 21]!;
    const born = Math.max(cell.bornS, inst.bornS ?? 0);
    const dur = Math.max(1e-4, cell.growS > 0 ? cell.growS : defaultGrowS);
    const grow = switches.parentGrowth && born > 0 ? smoothstep01(0, 1, (nowS - born) / dur) : 1;
    const offset = inst.parentOffset ?? [0, 0, 0];
    const grown: [number, number, number] = [
      inst.position[0] + (1 - grow) * offset[0],
      inst.position[1] + (1 - grow) * offset[1],
      inst.position[2] + (1 - grow) * offset[2],
    ];
    const beside = (by: readonly [number, number, number] = [0, 0, 0]): [number, number, number] => [grown[0] + by[0], grown[1] + by[1], grown[2] + by[2]];
    const cam = cameraPositionOf(views, cell.frameIndex, beside(inst.centre));

    const inner = Math.max(Math.abs(cam.camX), Math.abs(cam.camY)) + inst.radiusM < (input.innerM ?? 0);
    if (switches.frustumCull && (inner || sphereOutsideView(cam.camX, cam.camY, cam.depthM, inst.radiusM, cam.focalPx, width, height, nearM))) {
      culledFrustum++;
      continue;
    }
    const effDepth = Math.max(nearM, cam.depthM - inst.radiusM);
    const diamPx = 2 * (inst.radiusM / effDepth) * cam.focalPx;
    const gone = inst.thin ? thinned(diamPx, minSizePx, inst.lot ?? 0) <= 0 : !(inst.keepPoint || cell.keepPoint);
    if (switches.sizeCull && diamPx < minSizePx && gone) {
      culledSmall++;
      continue;
    }
    if (switches.occlusionCull && sphereOccludedByHiz(cam.camX, cam.camY, cam.depthM, inst.radiusM, cam.focalPx, width, height, nearM, hiz)) {
      culledOccluded++;
      continue;
    }

    const arch = archetypes[inst.archetypeIndex]!;
    const firstB = firstBucketOf[inst.archetypeIndex]!;
    const whole = inst.whole ?? { centre: inst.centre ?? [0, 0, 0], radiusM: inst.radiusM };
    const by = input.levelsBy, from = cameraPositionOf(by?.rows ?? views, cell.frameIndex, beside(whole.centre));
    const levelDistanceM = Math.max(by?.nearM ?? nearM, Math.hypot(from.camX, from.camY, from.depthM) - whole.radiusM), allowedPx = by?.targetErrorPx ?? targetErrorPx;
    const scaleM = inst.sized ? inst.scaleM : 1, pxPerM = scaleM / levelDistanceM * from.focalPx;
    const { levels, rough } = pickLevels(arch.lods, pxPerM, allowedPx, switches, (by?.errorM ?? 0) / scaleM, cell.shows);
    if (!levels.length) { culledNotReady++; continue; }
    if (rough) lodFallbackCoarser++;
    drawnInstances++;
    drawnByLod[Math.min(3, levels.reduce((a, b) => b.ends - b.begins > a.ends - a.begins ? b : a).level)]!++;
    const passes = levels.length > 1 || levels[0]!.begins > 0 || levels[0]!.ends < passingStep(1);
    for (const { level: lodIndex, begins, ends } of levels) {
      const bucketIndex = firstB + lodIndex, whole = !begins && ends === passingStep(1);
      trianglesDrawn += Math.floor(arch.lods[lodIndex]!.indexCount / 3);
      perBucket[bucketIndex + (passes ? flatBuckets.length : 0)]!.push({ instanceIndex: i, bucketIndex, archetypeIndex: inst.archetypeIndex, lodIndex,
        depthM: cam.depthM > 0 ? cam.depthM : 0, growShare: grow, ...!whole && { passing: ends ? { begins, ends } : { begins: 1, ends: 1 } } });
    }
  }

  const draws: IndirectBucketDraw[] = [];
  const visible: SurvivingInstance[] = [];
  let activeBuckets = 0;
  for (let b = 0; b < drawnBuckets.length; b++) {
    const list = perBucket[b]!;
    if (switches.depthSort && list.length > 1) {
      list.sort((x, y) => x.depthM - y.depthM || x.instanceIndex - y.instanceIndex);
    }
    const meta = drawnBuckets[b]!;
    const firstInstance = visible.length;
    if (list.length > 0) activeBuckets++;
    for (let k = 0; k < list.length; k++) visible.push(list[k]!);
    draws.push({
      bucketIndex: b,
      archetypeIndex: meta.archetypeIndex,
      lodIndex: meta.lodIndex,
      indexCount: meta.indexCount,
      instanceCount: list.length,
      firstIndex: meta.firstIndex,
      baseVertex: meta.baseVertex,
      firstInstance,
    });
  }

  return {
    counts: {
      sentInstances,
      drawnInstances,
      hiddenInstances: sentInstances - drawnInstances,
      culledFrustum,
      culledSmall,
      culledOccluded,
      culledByCell,
      culledNotReady,
      culledReplaced,
      drawnByLod,
      trianglesDrawn,
      lodFallbackCoarser,
      activeBuckets,
      slices: 1,
      bufferBytes: 0,
    },
    draws,
    visible,
  };
}
