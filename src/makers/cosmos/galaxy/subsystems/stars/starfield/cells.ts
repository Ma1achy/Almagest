import * as det from '../../../../../../core/math/det';
import { broken } from '../../../../../../core/result';
import { faintCeiling, sampleLocalStar } from '../../../scene/stellar/star-counts';
import {
  binaryLevel,
  binarySeparationCells,
  binaryVerticalScale,
  companionRank,
  encodeCellKey53,
  hashCellKey,
  vtCellSize,
} from '../../../../../../universe/web/lattice';
import { visitCells } from '../../../../../../universe/web/octree';
import { starCells } from '../star-cells';
import { mainSequenceWeight, maxPhysicalStarLum1e6LsunR } from '../../../scene/stellar/luminosity';
import { STREAM_OCTREE_BASE } from '../../volume-grid';
import { copyPointRecords, STELLAR_POINT_BYTES } from '../../../types';
import type { StellarView } from '../../../scene/stellar/view';
import { pcg4d } from '../../../../../../core/random/rng';
import { STELLAR_POINT_FLOATS, SourceShape, GalacticComponent, SourceProvenance, Word, packPopulationBits, packSourceFlags } from '../../../types';
import { smoothstep01 } from '../../galaxy-field';
import { evalDiscWarpZ } from '../../disc/warp';
import { evalTngStellarPopulation } from '../../disc/features';
import { StellarPointWriter } from '../../writer';
import { ownedByCatalogue } from '../../../scene/stellar/solar-neighbourhood';
import { u32ToF01 } from './draws';
import { evalLocalGalaxyDensity3D } from './sampling';
import { EMPTY_CELL_F32, lightOf, stellarAgeLogYears, writePoint } from './points';
import { StarfieldModel } from './model';

const dynamicMeta = Uint32Array.from({length: 16}, (_, i) =>
  packPopulationBits(i & 1, GalacticComponent.DISC, SourceProvenance.PROCEDURAL_SUB_PSF_LOD,
    packSourceFlags({archetype: SourceShape.POINT_STAR, hierarchyLevel: i >> 1})));

const maxFieldStars = 76;

export interface PrefetchedStarfieldCell {
  key53: number;
  buffer: ArrayBuffer;
  offset?: number;
  bytes?: number;
  sourceAnchors?: ArrayBuffer;
}

// source: an exponential layer above and below its plane, cut where a thousandth of it is left
const laplace = (u: number, height: number) => {
  const side = 2 * u - 1;
  return -Math.sign(side) * height * 0.85 * det.log(Math.max(1 - Math.abs(side) * 0.96, 1e-3));
};
// source: OURS, a star that would fall outside its cell is turned back at the wall; held at the wall it would draw the cell, and the plane of the disc is a wall
const inCell = (at: number, least: number, size: number) => {
  const turns = Math.abs((at - least) / size) % 2;
  return least + size * Math.min(turns > 1 ? 2 - turns : turns, 0.999);
};

export class StarfieldCells extends StarfieldModel {
  ingestPrefetchedCells(
    modelKey: string,
    entries: readonly PrefetchedStarfieldCell[],
  ): number {
    if (modelKey !== this.modelKey || entries.length === 0) return 0;
    let added = 0;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i]!;
      if (!this.cellCache.has(e.key53)) {
        const bytes = e.bytes ?? e.buffer.byteLength;
        let sourceAnchors: Int32Array | undefined;
        if (bytes % STELLAR_POINT_BYTES !== 0) broken('Truncated worker point block');
        if (this.trackYoungAnchors && bytes !== 0) {
          const n = bytes / (STELLAR_POINT_FLOATS * Float32Array.BYTES_PER_ELEMENT);
          if (!Number.isInteger(n) || e.sourceAnchors?.byteLength !== n * Int32Array.BYTES_PER_ELEMENT) continue;
          sourceAnchors = new Int32Array(e.sourceAnchors);
          if (sourceAnchors.some(id => id !== -1 && this.ctx?.anchors[id]?.kind !== 1)) continue;
        }
        this.insertCache(e.key53, bytes ? new Float32Array(e.buffer, e.offset ?? 0, bytes / 4) : EMPTY_CELL_F32, sourceAnchors);
        added++;
      }
    }
    return added;
  }

  generatePrefetchCellsForPoses(
    poses: readonly StellarView[],
    known: Set<number>,
    maxNewCells = 36,
    shard = 0,
    shards = 1,
  ): PrefetchedStarfieldCell[] {
    const out: PrefetchedStarfieldCell[] = [];
    if (!this.ctx || poses.length === 0) return out;

    for (const sight of poses) {
      if (out.length >= maxNewCells) break;
      visitCells(starCells(sight, this.ctx, this.past), ({ level, edge }, x, y, z, key53) => {
        if (((x + y + z) % shards + shards) % shards !== shard) return true;
        const held = known.delete(key53);
        known.add(key53);
        if (held) return true;
        const { block, sourceAnchors } = this.getOrGenerateOctreeCell(level, x, y, z, edge, key53);
        const copy = new Float32Array(new ArrayBuffer(block.byteLength));
        copyPointRecords(copy, 0, block, block.length / STELLAR_POINT_FLOATS);
        out.push({ key53, buffer: copy.buffer,
          ...(sourceAnchors ? { sourceAnchors: sourceAnchors.slice().buffer } : {}) });
        return out.length < maxNewCells;
      });
    }
    return out;
  }

  private readonly cellWriter = new StellarPointWriter(maxFieldStars * 2);

  candidates(level: number, ix: number, iy: number, iz: number): Float32Array { return this.ctx ? this.getOrGenerateOctreeCell(level, ix, iy, iz, vtCellSize(level)).block : EMPTY_CELL_F32; }

  protected getOrGenerateOctreeCell(
    level: number,
    ix: number,
    iy: number,
    iz: number,
    cellSize: number,
    key53 = encodeCellKey53(level, ix, iy, iz),
  ): { block: Float32Array; sourceAnchors?: Int32Array; hit: boolean } {
    const existing = this.cellCache.get(key53);
    if (existing) {
      this.cellCache.delete(key53);
      this.cellCache.set(key53, existing);
      return { block: existing.block, sourceAnchors: existing.sourceAnchors, hit: true };
    }

    const ctx = this.ctx!;
    const p = ctx.params;
    const seed = p.seed >>> 0;
    const minX = ix * cellSize;
    const minY = iy * cellSize;
    const minZ = iz * cellSize;
    const maxZ = minZ + cellSize;
    const cx = minX + 0.5 * cellSize;
    const cy = minY + 0.5 * cellSize;
    const cz = minZ + 0.5 * cellSize;

    const rMid = det.hypot(cx, cy);
    const phiMid = det.atan2(cy, cx);
    const zMidplane = evalDiscWarpZ(ctx, rMid, phiMid);
    const zProbe = Math.min(Math.max(zMidplane, minZ), maxZ);
    const peakDens = evalLocalGalaxyDensity3D(ctx, cx, cy, zProbe, this.mergerVol);

    if (peakDens.totalDens < 0.012 &&
        (level < 3 || !this.hasNearbyAnchor(cx, cy, cz, 0.87 * cellSize))) {
      this.insertCache(key53, EMPTY_CELL_F32);
      return { block: EMPTY_CELL_F32, hit: false };
    }

    const retained = this.stellarCells.get(key53);
    if (retained) {
      this.insertCache(key53, retained.block, retained.sourceAnchors);
      return { ...retained, hit: true };
    }

    const cellHash = hashCellKey(level, ix, iy, iz);
    const hzDisc = Math.max(p.thick * 0.62, 0.018);
    const slabFill = Math.min(1.0, (2.2 * hzDisc) / Math.max(cellSize, 1e-5));
    const effectiveDens = peakDens.totalDens * (0.35 + 0.65 * slabFill);
    const subParsecVolTaper = level <= 6 ? 1.0 : Math.max(0.06, det.pow(0.58, level - 6));
    const sampling = ctx.gas ? 1 + 12 * smoothstep01(1, 4, level) : 1;
    const fieldTargetStars = Math.min(maxFieldStars, Math.max(0, Math.round(effectiveDens * 68 * sampling * subParsecVolTaper)));
    if (fieldTargetStars <= 0) {
      this.insertCache(key53, EMPTY_CELL_F32);
      return { block: EMPTY_CELL_F32, hit: false };
    }

    const writer = this.cellWriter;
    writer.count = 0;
    const levelLumScale = (p.intrinsicLum1e6LsunR / 18000) * 0.072 * det.pow(3.03, -level);
    const metaOffset = 2 * Math.min(level, 7);
    const localLF = p.localIsm && p.enablePopulationStars !== false && levelLumScale < faintCeiling;

    const hubCount = level >= 3 && peakDens.sfFrac > 0.18 ? 3 : 0;
    const hubs: [number, number, number][] = [];
    for (let h = 0; h < hubCount; h++) {
      const [hx, hy, hz] = pcg4d(seed ^ cellHash, STREAM_OCTREE_BASE + 85, h, 0);
      hubs.push([
        minX + (0.15 + 0.70 * u32ToF01(hx)) * cellSize,
        minY + (0.15 + 0.70 * u32ToF01(hy)) * cellSize,
        cellSize > 2.5 * hzDisc ? inCell(zMidplane + laplace(u32ToF01(hz), hzDisc), minZ, cellSize) : minZ + u32ToF01(hz) * cellSize,
      ]);
    }

    const elapsedMyr = p.catalogueClock ? p.stellarTimeMyr ?? 0 : 0;
    const maxTrials = fieldTargetStars * 3;
    let starsEmitted = 0;
    for (let trial = 0; trial < maxTrials && starsEmitted < fieldTargetStars; trial++) {
      const [h0, h1, h2, h3] = pcg4d(seed ^ cellHash, STREAM_OCTREE_BASE + level, trial, 0);
      const [h4, h5] = pcg4d(seed ^ cellHash, STREAM_OCTREE_BASE + level, trial, 1);
      const uPop = u32ToF01(h4);

      let x = minX + u32ToF01(h0) * cellSize;
      let y = minY + u32ToF01(h1) * cellSize;
      let z = minZ + u32ToF01(h2) * cellSize;

      if (hubCount && uPop < 0.58 * peakDens.sfFrac) {
        const hub = hubs[trial % hubCount]!;
        const rEffHub = cellSize * 0.09 * Math.sqrt(Math.max(det.pow(Math.max(u32ToF01(h0), 0.08), -1.6) - 1.0, 0.01));
        const thH = 2.0 * Math.PI * u32ToF01(h1);
        const czH = 2.0 * u32ToF01(h2) - 1.0;
        const szH = Math.sqrt(Math.max(1.0 - czH * czH, 0.0));
        x = inCell(hub[0] + rEffHub * szH * det.cos(thH), minX, cellSize);
        y = inCell(hub[1] + rEffHub * szH * det.sin(thH), minY, cellSize);
        z = inCell(hub[2] + rEffHub * czH * 0.7, minZ, cellSize);
      } else if (
        cellSize > 2.5 * hzDisc &&
        zMidplane >= minZ - hzDisc &&
        zMidplane <= maxZ + hzDisc &&
        (h0 & 3) !== 0
      ) {
        const zCand = zMidplane + laplace(u32ToF01(h2), hzDisc);
        if (zCand >= minZ && zCand <= maxZ) z = zCand;
      }

      const uAccept = u32ToF01(h3);
      const loc = evalLocalGalaxyDensity3D(ctx, x, y, z, this.mergerVol);
      const acceptProb = loc.totalDens / Math.max(peakDens.totalDens * 1.05, 0.02);
      if (uAccept > acceptProb) continue;

      const uLum = u32ToF01(h5);
      const rCyl = det.hypot(x, y);
      const [baseAge, logZ, qGateLoc] = evalTngStellarPopulation(ctx, rCyl, Math.abs(z), loc.sfFrac, uPop);
      let age = baseAge;
      const sfCut = loc.sfFrac > 0.05 ? loc.sfFrac * 0.62 : 0.0;
      if (sfCut > 0.0 && uPop < sfCut) {
        age = 6.42 + 1.45 * (uPop / Math.max(sfCut, 1e-3));
      } else if (ctx.wEllip < 0.5 && Math.abs(z) < hzDisc * 1.65 && uPop < sfCut + 0.24 * qGateLoc) {
        age = Math.min(baseAge, 7.68 + 1.08 * ((uPop - sfCut) / Math.max(0.24 * qGateLoc, 1e-3)));
      } else if (uPop > 0.68) {
        age = 9.55 + 0.52 * (uPop - 0.68);
      }
      const ageNow = stellarAgeLogYears(age, elapsedMyr);
      if (ageNow === undefined) continue;
      let lum: number;
      if (localLF) {
        lum = sampleLocalStar(uLum, levelLumScale);
      } else {
        const supergiantTail =
          uLum > 0.964 ? 26.0 * det.pow((uLum - 0.964) / 0.036, 2.35) : 0.0;
        const giantBranch = 3.2 * det.pow(uLum, 6.2);
        const physCeil = maxPhysicalStarLum1e6LsunR(ageNow) * 3.4;
        const rawLum = levelLumScale * mainSequenceWeight(uLum) * (0.085 + 1.15 * det.pow(uLum, 2.15) + giantBranch + supergiantTail);
        const rEdd = rawLum / Math.max(physCeil, 1e-12);
        lum = physCeil * (rEdd / (1.0 + rEdd));
      }

      const primary = Math.max(lum, 1e-10);
      writePoint(writer, x, y, z, primary, ageNow, logZ, .00015,
        dynamicMeta[metaOffset + +(ageNow < 7.6)]!, cellHash + trial);
      starsEmitted++;

      if (level >= binaryLevel && u32ToF01(h3 ^ h4) < (age < 7.8 ? 0.55 : 0.34)) {
        const sepB = cellSize * binarySeparationCells(u32ToF01(h0 ^ h5));
        const angB = 2.0 * Math.PI * u32ToF01(h1 ^ h4);
        const qB = 0.28 + 0.62 * u32ToF01(h2 ^ h5);
        const ageB = Math.min(10.05, age + 0.45 * (1.0 - qB));
        const companionAge = stellarAgeLogYears(ageB, elapsedMyr);
        if (companionAge === undefined) continue;
        const bx = x + sepB * det.cos(angB);
        const by = y + sepB * det.sin(angB);
        const bz = z + sepB * binaryVerticalScale * (uPop - 0.5);
        const companion = Math.max(lum * det.pow(qB, 2.2), 1e-10);
        writePoint(writer, bx, by, bz, companion, companionAge, logZ, .00015,
          dynamicMeta[metaOffset + +(companionAge < 7.6)]!, cellHash + companionRank + trial);
      }
    }

    const block = writer.buf.slice(0, writer.count * STELLAR_POINT_FLOATS);
    const owners = this.trackYoungAnchors ? new Int32Array(writer.count).fill(-1) : undefined;
    this.insertCache(key53, block, owners);
    return { block, sourceAnchors: owners, hit: false };
  }

  protected measuredStars(block: Float32Array, kpcPerUnit: number) {
    let lums = this.measured.get(block);
    if (lums !== undefined) return lums;
    lums = null;
    for (let i = 0, o = 0; o < block.length; i++, o += STELLAR_POINT_FLOATS) {
      const logAmp = block[o + Word.log_amp]!;
      const lum = lightOf(logAmp);
      if (!ownedByCatalogue(block[o]!, block[o + 1]!, block[o + 2]!, lum, kpcPerUnit)) continue;
      lums ??= new Float32Array(block.length / STELLAR_POINT_FLOATS);
      lums[i] = lum;
    }
    this.measured.set(block, lums);
    return lums;
  }

}
