import { encodeCellKey53 } from '../../../../../../universe/web/lattice';
import { type TreeCell } from '../../../../../../universe/web/octree';
import { EditCache } from '../../../scene/edit-cache';
import { buildGalaxyScene, isComposed } from '../../../scene/galaxy-spec';
import { RADIATIVE_SPLAT_3D_FLOATS } from '../../../types';
import { clusterStarLum } from '../../../scene/regions/hii-clusters';
import { buildGalaxyStructureContext, type ClusterNebulaAnchor, type GalaxyStructureContext } from '../../galaxy-field';
import type { CameraStarfieldStats } from './stats';
import { generateBaseStars, placedStars, regionStars, joinStars } from './catalogue';
import { type MergerDensityVolume, buildSceneDensityVolume, sceneDensityVolumeFor } from './volume';
import { starInputs } from './key';

const HELD_CELLS = 8192;

interface CachedCellEntry {
  block: Float32Array;
  sourceAnchors?: Int32Array;
}

export class StarfieldModel {
  past = 0;
  protected modelKey = '';
  protected ctx: GalaxyStructureContext | null = null;
  private volume: MergerDensityVolume | null = null;
  private buildVolume: (() => MergerDensityVolume) | null = null;
  protected get mergerVol() {
    if (this.buildVolume) {
      this.volume = this.buildVolume();
      this.buildVolume = null;
    }
    return this.volume;
  }
  private anchorBuckets = new Map<number, ClusterNebulaAnchor[]>();
  private readonly anchorGridInv = 1.0 / 0.35;

  private readonly stars: EditCache<Float32Array<ArrayBuffer>>;
  private baseStarsBuf: Float32Array<ArrayBuffer> = new Float32Array(new ArrayBuffer(0));
  protected baseStarCount = 0;

  protected readonly cellCache = new Map<number, CachedCellEntry>();
  protected measured = new WeakMap<Float32Array, Float32Array | null>();
  protected readonly stellarCells = new Map<number, CachedCellEntry>();
  private stellarKey?: string;
  private prevCopiedCells = new Float64Array(0);
  protected prevCopiedCount = -1;
  private compactWords = new Uint32Array(0);
  private compactCount = 0;
  readonly cells: TreeCell[] = [];
  readonly spans: { end: number; cell: TreeCell }[] = [];
  drawn = 0;
  protected lastPoseKey = '';
  protected lastMemoStats: CameraStarfieldStats | null = null;
  protected lastMemoSplatsRef: Float32Array | null = null;
  protected lastMemoWeightsRef: Float32Array | null = null;
  protected lastMemoSourceAnchorsRef: Int32Array | undefined;

  constructor(protected readonly trackYoungAnchors = false, private readonly maxCachedCells = HELD_CELLS,
    historyBytes = 24 << 20) {
    this.stars = new EditCache(historyBytes);
  }

  setWorkerContext(modelKey: string, ctx: GalaxyStructureContext): void {
    if (modelKey === this.modelKey && this.ctx) return;
    this.modelKey = modelKey;
    this.ctx = ctx;
    this.stellarCells.clear();
    this.stellarKey = undefined;
    this.cellCache.clear();
    this.prevCopiedCount = -1;
    this.compactCount = 0;
    this.lastPoseKey = '';
    this.lastMemoStats = null;
    this.anchorBuckets.clear();
    this.volume = null;
    this.buildVolume = isComposed(ctx.params) ? () => sceneDensityVolumeFor(ctx.params) : null;
  }

  getModelKey(): string {
    return this.modelKey;
  }

  private anchorBucket(bx: number, by: number, bz: number) {
    const key = encodeCellKey53(1, bx, by, bz);
    let list = this.anchorBuckets.get(key);
    if (list) return list;
    list = [];
    const inv = this.anchorGridInv;
    for (const a of this.ctx!.anchors) {
      const reach = Math.max(a.radius * 3.5, 0.04);
      if (Math.floor((a.x - reach) * inv) > bx || Math.floor((a.x + reach) * inv) < bx ||
          Math.floor((a.y - reach) * inv) > by || Math.floor((a.y + reach) * inv) < by ||
          Math.floor((a.z - reach) * inv) > bz || Math.floor((a.z + reach) * inv) < bz) continue;
      list.push(a);
      if (list.length === 24) break;
    }
    if (this.anchorBuckets.size >= this.maxCachedCells) this.anchorBuckets.clear();
    this.anchorBuckets.set(key, list);
    return list;
  }

  protected hasNearbyAnchor(cx: number, cy: number, cz: number, halfDiag: number): boolean {
    if (!this.ctx?.anchors.length) return false;
    const inv = this.anchorGridInv;
    const list = this.anchorBucket(Math.floor(cx * inv), Math.floor(cy * inv), Math.floor(cz * inv));
    for (let i = 0; i < list.length; i++) {
      const a = list[i]!;
      const maxD = a.radius * 3.5 + halfDiag;
      const dx = a.x - cx;
      const dy = a.y - cy;
      const dz = a.z - cz;
      if (dx * dx + dy * dy + dz * dz <= maxD * maxD) return true;
    }
    return false;
  }

  setModel(
    modelKey: string,
    ctx: GalaxyStructureContext,
    resolvedStarLum1e6LsunR: number,
    prepared?: Float32Array<ArrayBuffer>,
  ): { baseStars: Float32Array<ArrayBuffer>; baseCount: number } {
    const p = ctx.params;
    const merger = isComposed(p);
    const independent = !merger && !!ctx.gas && ctx.useDustColumn && ctx.wEllip <= .02;
    const key = JSON.stringify([resolvedStarLum1e6LsunR, starInputs(p, independent),
      independent, ctx.anchors]);
    if (modelKey === this.modelKey && this.ctx === ctx && key === this.stellarKey) {
      return { baseStars: this.baseStarsBuf, baseCount: this.baseStarCount };
    }
    if (!independent || key !== this.stellarKey) this.stellarCells.clear();
    this.stellarKey = key;
    this.modelKey = modelKey;
    this.ctx = ctx;
    this.cellCache.clear();
    this.prevCopiedCount = -1;
    this.compactCount = 0;
    this.lastPoseKey = '';
    this.lastMemoStats = null;
    this.anchorBuckets.clear();

    if (
      p.enableCameraStars === false ||
      p.scaffoldOnly ||
      p.subjectMode === 'star' ||
      p.subjectMode === 'artefact' ||
      resolvedStarLum1e6LsunR <= 0
    ) {
      this.volume = this.buildVolume = null;
      this.baseStarsBuf = new Float32Array(new ArrayBuffer(0));
      this.baseStarCount = 0;
      return { baseStars: this.baseStarsBuf, baseCount: 0 };
    }

    const cached = this.stars.get(key) ?? prepared;
    if (prepared && prepared === cached) this.stars.put(key, prepared, prepared.buffer.byteLength);
    if (cached) {
      this.volume = null;
      this.buildVolume = merger ? () => sceneDensityVolumeFor(p) : null;
      this.baseStarsBuf = cached;
      this.baseStarCount = cached.length / RADIATIVE_SPLAT_3D_FLOATS;
      return {baseStars: cached, baseCount: this.baseStarCount};
    }
    if (merger) {
      const scene = buildGalaxyScene(p);
      const ctxs = scene.galaxies.map((g) => buildGalaxyStructureContext(g.spec.params, !scene.dynamics));
      this.volume = null;
      this.buildVolume = () => buildSceneDensityVolume(scene, ctxs);
      this.baseStarsBuf = joinStars(scene.galaxies.map((g, gi) =>
        placedStars(ctxs[gi]!, g.map, p.nStellar)));
      this.stars.put(key, this.baseStarsBuf, this.baseStarsBuf.byteLength);
      this.baseStarCount = this.baseStarsBuf.length / RADIATIVE_SPLAT_3D_FLOATS;
      return { baseStars: this.baseStarsBuf, baseCount: this.baseStarCount };
    }

    this.volume = this.buildVolume = null;
    this.baseStarsBuf = joinStars([generateBaseStars(ctx, resolvedStarLum1e6LsunR - clusterStarLum(ctx), p.nStellar, 1), regionStars(ctx)], false);
    this.stars.put(key, this.baseStarsBuf, this.baseStarsBuf.byteLength);
    this.baseStarCount = this.baseStarsBuf.length / RADIATIVE_SPLAT_3D_FLOATS;
    return { baseStars: this.baseStarsBuf, baseCount: this.baseStarCount };
  }

  protected insertCache(key53: number, block: Float32Array, sourceAnchors?: Int32Array): void {
    if (this.cellCache.size >= this.maxCachedCells) {
      const oldest = this.cellCache.keys().next();
      if (!oldest.done) {
        this.cellCache.delete(oldest.value);
      }
    }
    const entry = { block, sourceAnchors };
    this.cellCache.set(key53, entry);
    if (this.stellarKey && this.ctx?.gas && this.ctx.useDustColumn && block.length) {
      this.stellarCells.delete(key53);
      this.stellarCells.set(key53, entry);
      if (this.stellarCells.size > this.maxCachedCells) {
        this.stellarCells.delete(this.stellarCells.keys().next().value!);
      }
    }
  }

  *held(): Generator<Float32Array> {
    yield this.baseStarsBuf;
    for (const cell of this.cellCache.values()) if (cell.block.length) yield cell.block;
  }

  protected curCopiedCells = new Float64Array(1024);

  protected copiedChanges(
    compacted: boolean, outSplats: Float32Array, written: number, maxDynamicSlots: number, copiedCellCount: number,
  ) {
    const stride = RADIATIVE_SPLAT_3D_FLOATS;
    let unchangedPrefix = 0;
    let splatsChanged: boolean;
    if (compacted) {
      const words = new Uint32Array(outSplats.buffer, outSplats.byteOffset, written * stride);
      const limit = this.prevCopiedCount === -1 ? Math.min(written, this.compactCount) * stride : 0;
      let i = 0;
      while (i < limit && words[i] === this.compactWords[i]) i++;
      unchangedPrefix = Math.floor(i / stride);
      splatsChanged = unchangedPrefix !== written || this.compactCount !== written;
      if (this.compactWords.length < words.length) this.compactWords = new Uint32Array(maxDynamicSlots * stride);
      this.compactWords.set(words);
      this.compactCount = written;
      this.prevCopiedCount = -1;
    } else {
      this.compactCount = 0;
      splatsChanged = copiedCellCount !== this.prevCopiedCount;
      const common = Math.min(copiedCellCount, this.prevCopiedCount);
      for (let i = 0; i < common; i++) {
        const k = 2 * i;
        if (this.curCopiedCells[k] !== this.prevCopiedCells[k] ||
            this.curCopiedCells[k+1] !== this.prevCopiedCells[k+1]) {
          splatsChanged = true;
          break;
        }
        unchangedPrefix += this.curCopiedCells[k+1]!;
      }
      if (splatsChanged) {
        const length = copiedCellCount * 2;
        if (this.prevCopiedCells.length < length) this.prevCopiedCells = new Float64Array(Math.max(length, 1024));
        this.prevCopiedCells.set(this.curCopiedCells.subarray(0, length));
        this.prevCopiedCount = copiedCellCount;
      }
    }
    return { splatsChanged, unchangedPrefix };
  }
}
