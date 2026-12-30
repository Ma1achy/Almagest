import { broken } from '../../../../../core/result';
import { visitCells, type FrameWalk } from '../../../../../universe/web/octree';
import { starCells } from './star-cells';
import { copySplatRecords, RADIATIVE_SPLAT_3D_FLOATS } from '../../types';
import type { StellarView } from '../../scene/stellar/view';
import { pixelFootprint } from '../../../../../core/math/geometry/projection';
import { STELLAR_REACH_CELLS } from '../../../../../universe/web/lattice';
import { CORE_CELLS } from '../../scene/stellar/focus';
import { galaxyScale } from '../../scene/units';
import { smoothstep01 } from '../galaxy-field';
import { proceduralShare } from '../../scene/stellar/solar-neighbourhood';
import { compactStars } from './starfield/points';
import { ProjectedCells } from './starfield/tree/projection';
import type { CameraStarfieldStats } from './starfield/stats';

export type { CameraStarfieldStats } from './starfield/stats';
export { evalLocalGalaxyDensity3D } from './starfield/sampling';
export { hangsOnBirths } from './starfield/draws';
export * from './starfield/catalogue';
export { stellarLevels } from './star-cells';

export class CameraStarfieldRefiner extends ProjectedCells {

  updateDynamicOctree(
    sight: StellarView,
    outSplats: Float32Array,
    outWeights: Float32Array,
    weightStartIdx: number,
    maxDynamicSlots: number,
    collectDebug = false,
    outSourceAnchors?: Int32Array,
    projected = 0,
    walk?: FrameWalk,
  ): CameraStarfieldStats {
    if (outSourceAnchors && (!this.trackYoungAnchors || outSourceAnchors.length < maxDynamicSlots)) {
      broken('Young-source ownership requires opt-in and one output slot per dynamic primitive');
    }
    this.cells.length = 0;
    const local = 1 - projected;
    if (
      !this.ctx ||
      this.ctx.params.enableCameraStars === false ||
      this.ctx.params.scaffoldOnly ||
      this.ctx.params.subjectMode === 'star' ||
      this.ctx.params.subjectMode === 'artefact' ||
      maxDynamicSlots <= 0 || (local === 0 && !!this.ctx.gas)
    ) {
      const changed = this.prevCopiedCount !== 0;
      this.prevCopiedCount = this.drawn = this.spans.length = 0;
      const key = this.ctx?.params.solarNeighbourhood ? sight.eye.join('/') : '';
      const weightsUnchanged = !changed && key === this.lastPoseKey;
      this.lastPoseKey = key;
      return {
        baseStarCount: this.baseStarCount,
        dynamicPrimCount: 0,
        activeOctreeLevels: 0,
        cachedCells: this.cellCache.size,
        cellHits: 0,
        cellMisses: 0,
        splatsChanged: changed,
        weightsUnchanged,
      };
    }

    const poseKey = !collectDebug
      ? `${sight.key}:${weightStartIdx}:${maxDynamicSlots}:${projected}:${this.past}`
      : '';
    if (
      poseKey !== '' &&
      poseKey === this.lastPoseKey &&
      this.lastMemoStats !== null &&
      this.lastMemoSplatsRef === outSplats &&
      this.lastMemoWeightsRef === outWeights &&
      this.lastMemoSourceAnchorsRef === outSourceAnchors
    ) {
      return {
        ...this.lastMemoStats,
        cachedCells: this.cellCache.size,
        cellMisses: 0,
        splatsChanged: false,
        weightsUnchanged: true,
      };
    }
    const view = starCells(sight, this.ctx, this.past);
    const { eye: [eyeX, eyeY, eyeZ], nearClip, focalPx } = view;
    let written = 0;
    let hits = 0;
    let misses = 0;
    let copiedCellCount = 0;

    let records = outSplats;
    let weights = outWeights;
    let owners = outSourceAnchors;
    const spans = this.spans;
    spans.length = 0;
    const stride = RADIATIVE_SPLAT_3D_FLOATS;
    const distance = (x: number, y: number, z: number) => Math.sqrt(x*x + y*y + z*z);
    const taper = (r: number) => r <= CORE_CELLS ? 1 : r >= STELLAR_REACH_CELLS ? 0 : 1 - smoothstep01(CORE_CELLS, STELLAR_REACH_CELLS, r);
    const kpcPerUnit = this.ctx.params.solarNeighbourhood ? galaxyScale(this.ctx.params) : 0;
    visitCells(view, (window, ix, iy, iz, key53, owner) => {
      const { level, edge: cs, fx: lFx, fy: lFy, fz: lFz, scale: lobeScale, bulge: wBulgeLobe } = window;
      const { block, sourceAnchors, hit } = this.visibleCell(level, ix, iy, iz, cs, key53);
      if (hit) hits++;
      else misses++;

      const nPrims = block.length / RADIATIVE_SPLAT_3D_FLOATS;
      if (nPrims <= 0) return true;

      const end = written + nPrims;
      if (end > maxDynamicSlots && (records === outSplats || end * stride > records.length)) {
        const capacity = 2 * end;
        const grown = new Float32Array(capacity * stride);
        copySplatRecords(grown, 0, records, written);
        records = grown;
        const fades = new Float32Array(weightStartIdx + capacity);
        fades.set(weights.subarray(weightStartIdx, weightStartIdx + written), weightStartIdx);
        weights = fades;
        if (owners) {
          const ids = new Int32Array(capacity);
          ids.set(owners.subarray(0, written));
          owners = ids;
        }
      }
      if (owners) {
        if (!sourceAnchors) broken('Missing young-anchor ownership for cached block');
        owners.set(sourceAnchors, written);
      }
      records.set(block, written * stride);

      const atEye = lFx === eyeX && lFy === eyeY && lFz === eyeZ;
      const invCs = 1.0 / cs;
      const offset = atEye ? 0 : distance(lFx - eyeX, lFy - eyeY, lFz - eyeZ);
      // source: the radial taper ends before two cell widths from the focus. The projected fade is one throughout if even that far edge fills 50 pixels.
      const farthest = Math.max(offset + 2 * cs, nearClip);
      const measured = kpcPerUnit ? this.measuredStars(block, kpcPerUnit) : null;
      const fullSize = !wBulgeLobe && !measured && cs / pixelFootprint(farthest, focalPx) > 50;
      for (let pIdx = 0; pIdx < nPrims; pIdx++) {
        const bo = pIdx * RADIATIVE_SPLAT_3D_FLOATS;
        const px = block[bo] ?? 0;
        const py = block[bo + 1] ?? 0;
        const pz = block[bo + 2] ?? 0;
        const fromFocus = distance(px - lFx, py - lFy, pz - lFz);
        let wRad = taper(fromFocus * invCs) * lobeScale;
        if (wBulgeLobe > 0 && window.primary) {
          const wBulgePrim = wBulgeLobe * taper(distance(px, py, pz) * invCs);
          if (wBulgePrim > wRad) wRad = wBulgePrim;
        }
        if (fullSize || wRad <= 0.0) {
          weights[weightStartIdx + written + pIdx] = wRad > 0 ? wRad * local : 0;
          continue;
        }
        const dEyePrim = atEye ? fromFocus : distance(px - eyeX, py - eyeY, pz - eyeZ);
        const sP = 1/pixelFootprint(Math.max(dEyePrim,nearClip),focalPx);
        const cellPx = sP * cs;
        const wProj = cellPx >= 50 ? 1 : cellPx <= 24 ? 0 : smoothstep01(24, 50, cellPx);
        let wPrim = wRad * wProj * local;
        if (wPrim && measured?.[pIdx]) {
          wPrim *= proceduralShare(dEyePrim * kpcPerUnit, (pz - eyeZ) * kpcPerUnit, measured[pIdx]!);
        }
        weights[weightStartIdx + written + pIdx] = wPrim;
      }

      const signatureIndex = copiedCellCount * 2;
      if (signatureIndex >= this.curCopiedCells.length) {
        const next = new Float64Array(this.curCopiedCells.length * 2);
        next.set(this.curCopiedCells);
        this.curCopiedCells = next;
      }
      this.curCopiedCells[signatureIndex] = key53;
      this.curCopiedCells[signatureIndex + 1] = nPrims;
      copiedCellCount++;
      written += nPrims;

      spans.push({ end, cell: { level, lo: [ix * cs, iy * cs, iz * cs], edge: cs, missing: false, owner } });
      return true;
    }, walk);

    for (let i = 0, at = 0; i < written; i++, at += stride) {
      const weight = weightStartIdx + i;
      if (weights[weight] && !view.visible(records[at]!, records[at + 1]!, records[at + 2]!)) weights[weight] = 0;
    }
    if (records !== outSplats) {
      written = compactStars(
        records, weights, owners, outSplats, outWeights, outSourceAnchors, weightStartIdx, written, maxDynamicSlots,
        view, spans,
      );
    }
    if (collectDebug) {
      let first = 0;
      for (const { end, cell } of spans) {
        for (let i = first; i < end; i++) if (outWeights[weightStartIdx + i]! > 1e-4) {
          this.cells.push(cell);
          break;
        }
        first = end;
      }
    }

    const { splatsChanged, unchangedPrefix } = this.copiedChanges(
      records !== outSplats, outSplats, written, maxDynamicSlots, copiedCellCount,
    );

    this.drawn = written;
    const resultStats: CameraStarfieldStats = {
      baseStarCount: this.baseStarCount,
      dynamicPrimCount: written,
      activeOctreeLevels: view.windows.reduce((deepest, w) => w.primary ? w.level : deepest, 0),
      cachedCells: this.cellCache.size,
      cellHits: hits,
      cellMisses: misses,
      splatsChanged,
      unchangedPrefix,
      weightsUnchanged: false,
    };

    if (poseKey !== '') {
      this.lastPoseKey = poseKey;
      this.lastMemoStats = {
        ...resultStats,
        cellHits: hits + misses,
        cellMisses: 0,
      };
      this.lastMemoSplatsRef = outSplats;
      this.lastMemoWeightsRef = outWeights;
      this.lastMemoSourceAnchorsRef = outSourceAnchors;
    } else {
      this.lastPoseKey = '';
      this.lastMemoStats = null;
    }

    return resultStats;
  }
}
