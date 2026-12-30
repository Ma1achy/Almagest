import { BoundedMap } from '../../core/memory/cache';
import type { TreeStar } from '../../makers/cosmos/galaxy/subsystems/stars/gives';
import { CameraStarfieldRefiner } from '../../makers/cosmos/galaxy/subsystems/stars/camera-starfield';
import type { GalaxyStructureContext } from '../../makers/cosmos/galaxy/subsystems/galaxy-field';
import { makeGalaxyPopulation } from '../../makers/cosmos/galaxy/presets/procedural/index';
import { STELLAR_POINT_FLOATS as stride, Word, type ProceduralGalaxyParams } from '../../makers/cosmos/galaxy/types';
import type { LocatedStar } from './field';

export interface StellarDraw {
  readonly ctx: GalaxyStructureContext;
  readonly light: number;
  readonly bright: Float32Array<ArrayBuffer>;
}

export interface PreparedStars extends StellarDraw {
  readonly base: readonly TreeStar[];
}

interface Indexed extends StellarDraw {
  readonly offsets: ReadonlyMap<number, number>;
  readonly decoded: WeakMap<Float32Array, readonly LocatedStar[]>;
}

const draws = new BoundedMap<string, Indexed>(3);

export function drawFor(refiner: CameraStarfieldRefiner, params: ProceduralGalaxyParams, galaxySeed: number,
  oldestGyr: number, allRanks: boolean, prepared?: StellarDraw) {
  const key = JSON.stringify([params, galaxySeed, oldestGyr, allRanks]);
  const saved = draws.get(key);
  if (saved) {
    refiner.setModel('far', saved.ctx, saved.light, saved.bright);
    return saved;
  }
  const data = prepared ?? makeDraw(params, allRanks, refiner);
  if (prepared) refiner.setModel('far', data.ctx, data.light, data.bright);
  const { bright, ctx, light } = data;
  let offsets: Map<number, number> | undefined;
  const draw: Indexed = {
    ctx, bright, light, decoded: new WeakMap(),
    get offsets() {
      if (offsets) return offsets;
      const words = new Uint32Array(bright.buffer, bright.byteOffset, bright.length);
      offsets = new Map();
      for (let i = 0; i < words.length; i += stride) offsets.set(words[i + Word.seed_id]!, i);
      return offsets;
    },
  };
  draws.set(key, draw);
  return draw;
}

function makeDraw(params: ProceduralGalaxyParams, allRanks: boolean, refiner: CameraStarfieldRefiner): StellarDraw {
  const data = makeGalaxyPopulation(params, { skipDustAndRemnants: true });
  const ctx = data.structureCtx, light = data.resolvedStarLum1e6LsunR, prepared = ctx.params;
  if (allRanks) ctx.params = { ...prepared, qualityTier: 'ultra_180k' };
  const bright = refiner.setModel('far', ctx, light).baseStars;
  ctx.params = prepared;
  return { ctx, bright, light };
}
