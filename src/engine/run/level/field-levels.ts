import { failed, succeeded, type Result } from '../../../core/result';
import { buildMipChain, type MipChain, type MipLevel } from './filter';
import type { Jobs, JobSource, Reason } from '../jobs/queue';

export type FieldRefineFault = { readonly kind: 'field-refine-failed'; readonly key: unknown; readonly cause: unknown };

export type FieldDomain = 'web' | 'galaxy' | 'system' | 'planet';
export type FieldLevelStrategy = 'whole-means' | 'coarse-law-refine';

export interface FieldCostRecord {
  readonly id: string;
  readonly domain: FieldDomain;
  readonly field: string;
  readonly fullCostMs: number;
  readonly coarseCostMs: number;
  readonly strategy: FieldLevelStrategy;
  readonly coarseLaw: string;
  readonly fineGrid: string;
  readonly startWholeRadiusPx: number;
}

// source: 60 Hz frame budget (16.67 ms); fields costing <= 16 ms are made whole and averaged down
export const CHEAP_FIELD_MS = 16;
// source: start building a planet's full globe once its apparent radius reaches 3 px (6 px diameter)
export const WORLD_GLOBE_START_PX = 3;

export function chooseFieldStrategy(fullCostMs: number, frameBudgetMs = CHEAP_FIELD_MS): FieldLevelStrategy {
  return fullCostMs <= frameBudgetMs ? 'whole-means' : 'coarse-law-refine';
}

export function shouldPrepareWholeGlobe(radiusPx: number, hasWholeGlobe: boolean): boolean {
  return !hasWholeGlobe && radiusPx >= WORLD_GLOBE_START_PX;
}

// source: measured on this Mac (Apple Silicon, single thread, seed 1, 29 Dec 2026) in tests/unit/engine/run/level/baseline-measure.test.ts
export const FIELD_LEVEL_TABLE: readonly FieldCostRecord[] = [
  {
    id: 'web.coarse',
    domain: 'web',
    field: 'coarse-density-pull',
    fullCostMs: 44.6,
    coarseCostMs: 18.5,
    strategy: chooseFieldStrategy(44.6),
    coarseLaw: 'band 1..4 Zel-dovich density and pull block (32^3 covering 1-8 Gpc)',
    fineGrid: 'level 6..9 peak and 2LPT field tiles',
    startWholeRadiusPx: 0,
  },
  {
    id: 'web.tiles',
    domain: 'web',
    field: 'catalogue-tiles',
    fullCostMs: 406.1,
    coarseCostMs: 3.84,
    strategy: chooseFieldStrategy(406.1),
    coarseLaw: 'CoarseWebField-modulated stand-ins + brightest real members',
    fineGrid: 'level 6..12 galaxy tiles (182-505 ms cold)',
    startWholeRadiusPx: 0,
  },
  {
    id: 'galaxy.stars-first',
    domain: 'galaxy',
    field: 'coarse-stars',
    fullCostMs: 102.7,
    coarseCostMs: 1,
    strategy: chooseFieldStrategy(102.7),
    coarseLaw: 'catalogue galaxy mark with integrated light and colour',
    fineGrid: '4000 lasting field stars (firstStars)',
    startWholeRadiusPx: 8,
  },
  {
    id: 'galaxy.full',
    domain: 'galaxy',
    field: 'splats-gas-dust-stars',
    fullCostMs: 4872.0,
    coarseCostMs: 102.7,
    strategy: chooseFieldStrategy(4872.0),
    coarseLaw: 'firstStars coarse starfield',
    fineGrid: 'full procedural splats, gas midplanes and starfield (madeGalaxy)',
    startWholeRadiusPx: 12,
  },
  {
    id: 'system.record',
    domain: 'system',
    field: 'orbits-and-bodies',
    fullCostMs: 2.15,
    coarseCostMs: 2.15,
    strategy: chooseFieldStrategy(2.15),
    coarseLaw: 'made whole at once (makeSystem)',
    fineGrid: 'full star system record with planet bulk properties',
    startWholeRadiusPx: 1,
  },
  {
    id: 'planet.crust',
    domain: 'planet',
    field: 'crust',
    fullCostMs: 1558.6,
    coarseCostMs: 2.5,
    strategy: chooseFieldStrategy(1558.6),
    coarseLaw: 'analytic large() continent and range field',
    fineGrid: 'Rust plate tectonics crustOf (64 coarse / 128 fine)',
    startWholeRadiusPx: WORLD_GLOBE_START_PX,
  },
  {
    id: 'planet.heights',
    domain: 'planet',
    field: 'heights',
    fullCostMs: 1425.3,
    coarseCostMs: 14.5,
    strategy: chooseFieldStrategy(1425.3),
    coarseLaw: 'coarse cube-face height grid + shore quantile',
    fineGrid: 'GLOBE_SIDE=192 heights, basins and detail patches',
    startWholeRadiusPx: WORLD_GLOBE_START_PX,
  },
  {
    id: 'planet.climate',
    domain: 'planet',
    field: 'climate',
    fullCostMs: 296.1,
    coarseCostMs: 0.2,
    strategy: chooseFieldStrategy(296.1),
    coarseLaw: 'warmthFromAfar analytic zonal climate bands, then n=8 coarse solver (116 ms)',
    fineGrid: 'buildWorldClimateSteps n=16 seasonal grid + CLIMATE_SIDE=48',
    startWholeRadiusPx: WORLD_GLOBE_START_PX,
  },
  {
    id: 'planet.water',
    domain: 'planet',
    field: 'water',
    fullCostMs: 1100.0,
    coarseCostMs: 2.0,
    strategy: chooseFieldStrategy(1100.0),
    coarseLaw: 'sea-level fraction from coarse heights and climate warmth',
    fineGrid: 'priority-flood rivers, lakes and endorheic basins (223k nodes)',
    startWholeRadiusPx: WORLD_GLOBE_START_PX,
  },
  {
    id: 'planet.life',
    domain: 'planet',
    field: 'life',
    fullCostMs: 567.2,
    coarseCostMs: 1.5,
    strategy: chooseFieldStrategy(567.2),
    coarseLaw: 'coarse growing() wood/grass/snow cover from climate and height',
    fineGrid: 'lifeOnGlobe barrier graph (409 ms) + solvePlaceWeb (158 ms)',
    startWholeRadiusPx: WORLD_GLOBE_START_PX,
  },
  {
    id: 'planet.ground-sheet',
    domain: 'planet',
    field: 'warm-ground-sheet',
    fullCostMs: 14.5,
    coarseCostMs: 14.5,
    strategy: chooseFieldStrategy(14.5),
    coarseLaw: 'made whole once globe is ready (livingSheet 33x33), coarse levels are box means',
    fineGrid: '33x33 patch grid per quadtree cell',
    startWholeRadiusPx: WORLD_GLOBE_START_PX,
  },
];

export interface WholeFieldPyramid {
  readonly chain: MipChain;
  readonly globalMean: Float32Array;
}

export function wholeFieldLevels(width: number, height: number, channels: number, fullData: Float32Array): WholeFieldPyramid {
  const chain = buildMipChain(width, height, channels, fullData);
  const top = chain.levels[chain.levels.length - 1]!;
  return { chain, globalMean: top.data.slice() };
}

export interface MeanRefinement {
  readonly refined: Float32Array;
  readonly maxDriftBefore: number;
  readonly maxDriftAfter: number;
}

export function refineWithMean(
  coarse: Float32Array,
  fine: Float32Array,
  coarseWidth: number,
  coarseHeight: number,
  fineWidth: number,
  fineHeight: number,
  channels: number,
): MeanRefinement {
  const refined = fine.slice();
  let maxDriftBefore = 0;
  let maxDriftAfter = 0;
  const meanBuf = new Float64Array(channels);
  for (let cy = 0; cy < coarseHeight; cy++) {
    const fy0 = Math.floor(cy * fineHeight / coarseHeight);
    const fy1 = Math.floor((cy + 1) * fineHeight / coarseHeight);
    for (let cx = 0; cx < coarseWidth; cx++) {
      const fx0 = Math.floor(cx * fineWidth / coarseWidth);
      const fx1 = Math.floor((cx + 1) * fineWidth / coarseWidth);
      const count = Math.max(1, (fx1 - fx0) * (fy1 - fy0));
      meanBuf.fill(0);
      for (let fy = fy0; fy < fy1; fy++) {
        for (let fx = fx0; fx < fx1; fx++) {
          const src = (fy * fineWidth + fx) * channels;
          for (let c = 0; c < channels; c++) meanBuf[c]! += refined[src + c]!;
        }
      }
      const cIdx = (cy * coarseWidth + cx) * channels;
      for (let c = 0; c < channels; c++) {
        const fineMean = meanBuf[c]! / count;
        const targetMean = coarse[cIdx + c]!;
        const delta = targetMean - fineMean;
        if (Math.abs(delta) > maxDriftBefore) maxDriftBefore = Math.abs(delta);
        for (let fy = fy0; fy < fy1; fy++) {
          for (let fx = fx0; fx < fx1; fx++) {
            refined[(fy * fineWidth + fx) * channels + c]! += delta;
          }
        }
      }
      meanBuf.fill(0);
      for (let fy = fy0; fy < fy1; fy++) {
        for (let fx = fx0; fx < fx1; fx++) {
          const src = (fy * fineWidth + fx) * channels;
          for (let c = 0; c < channels; c++) meanBuf[c]! += refined[src + c]!;
        }
      }
      for (let c = 0; c < channels; c++) {
        const drift = Math.abs(coarse[cIdx + c]! - meanBuf[c]! / count);
        if (drift > maxDriftAfter) maxDriftAfter = drift;
      }
    }
  }
  return { refined, maxDriftBefore, maxDriftAfter };
}

export interface LeveledFieldSpec<Key> {
  readonly id: string;
  readonly channels: number;
  readonly fullCostMs: number;
  readonly coarseWidth: number;
  readonly coarseHeight: number;
  readonly fineWidth: number;
  readonly fineHeight: number;
  evaluateCoarse(key: Key): Float32Array;
  evaluateFine(key: Key): Float32Array;
}

export class LeveledField<Key> {
  readonly strategy: FieldLevelStrategy;
  private readonly coarse: MipLevel;
  private fine?: MipLevel;
  private fullChain?: MipChain;
  private pending?: Promise<Result<MipLevel, FieldRefineFault>>;
  private readonly source: JobSource;

  constructor(private readonly spec: LeveledFieldSpec<Key>, private readonly key: Key) {
    this.strategy = chooseFieldStrategy(spec.fullCostMs);
    if (this.strategy === 'whole-means') {
      const fineData = spec.evaluateFine(key);
      this.fullChain = buildMipChain(spec.fineWidth, spec.fineHeight, spec.channels, fineData);
      this.fine = this.fullChain.levels[0]!;
      const coarseMatch = this.fullChain.levels.find(l => l.width <= spec.coarseWidth && l.height <= spec.coarseHeight) ?? this.fullChain.levels.at(-1)!;
      this.coarse = coarseMatch;
    } else {
      this.coarse = { width: spec.coarseWidth, height: spec.coarseHeight, data: spec.evaluateCoarse(key) };
    }
    this.source = {
      id: `field:${spec.id}`,
      jobs: {
        refine: {
          estimateMs: Math.max(1, Math.round(spec.fullCostMs)),
          remember: true,
          run: () => ({ data: spec.evaluateFine(key) }),
        },
      },
    };
  }

  get readyFine(): boolean { return this.fine !== undefined; }

  levelFor(wantFine: boolean): MipLevel {
    return wantFine && this.fine ? this.fine : this.coarse;
  }

  globalMean(): Float32Array {
    if (this.fullChain) return this.fullChain.levels.at(-1)!.data.slice();
    const { width, height, data } = this.coarse;
    const channels = this.spec.channels;
    const out = new Float32Array(channels);
    const n = Math.max(1, width * height);
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < channels; c++) out[c]! += data[i * channels + c]!;
    }
    for (let c = 0; c < channels; c++) out[c]! /= n;
    return out;
  }

  prepareFine(
    jobs: Jobs,
    reason: Reason = 'going',
    signal?: AbortSignal,
    errorPx = () => 1,
  ): Promise<Result<MipLevel, FieldRefineFault>> {
    if (this.fine) return Promise.resolve(succeeded(this.fine));
    if (!this.pending) {
      this.pending = jobs.request<{ data: Float32Array }>(this.source, 'refine', this.key, reason, signal, errorPx).then(
        (made): Result<MipLevel, FieldRefineFault> => {
          const { refined } = refineWithMean(
            this.coarse.data,
            made.data,
            this.coarse.width,
            this.coarse.height,
            this.spec.fineWidth,
            this.spec.fineHeight,
            this.spec.channels,
          );
          this.fine = { width: this.spec.fineWidth, height: this.spec.fineHeight, data: refined };
          this.pending = undefined;
          return succeeded(this.fine);
        },
        (cause): Result<MipLevel, FieldRefineFault> => {
          this.pending = undefined;
          return failed({ kind: 'field-refine-failed', key: this.key, cause });
        },
      );
    }
    return this.pending;
  }
}
