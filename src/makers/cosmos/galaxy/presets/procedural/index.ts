import { dearSteps } from '../../../../../core/tape/dear';
import { f16BitsToF32 } from './half';
import { absolutePitchOffset, USE_GALAXY_POTENTIAL } from '../../physics/galaxy-model';
import { fromVotesPhotometricFull, type Gz2CatalogExtras } from '../from-votes-photometric';
import { buildGalaxyScene } from '../../scene/galaxy-spec';
import { type VtPlace } from '../../scene/placement';
import { type CarriedField } from '../../scene/carried';
import { type GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { type ObRootDonor } from '../../subsystems/stars/star-clusters';
import { type ProceduralGalaxyParams } from '../../types';
import { PRESETS, type CorePresetId } from '../galaxies';
import { emissionSettings, placePopulation, assembleScene } from './placements';
import { galaxySteps } from './population';
import { atOnce } from '../../slices';

export { f16BitsToF32 };
export { PRESETS, type CorePresetId };

export function defaultParams(
  overrides: Partial<ProceduralGalaxyParams> = {},
): ProceduralGalaxyParams {
  const p = { ...structuredClone(PRESETS.spiral), stellarMixing: 1, ...overrides };
  if (USE_GALAXY_POTENTIAL) {
    p.pitchOffsetDeg ??= overrides.pitchDeg === undefined ? 0 : absolutePitchOffset(p);
  }
  return p;
}

export function fromVotesPhotometric(
  row: Record<string, number>,
  seed = 7,
  intrinsicLum1e6LsunR = 18000,
  extras: Gz2CatalogExtras = {},
): ProceduralGalaxyParams {
  return fromVotesPhotometricFull(row, seed, intrinsicLum1e6LsunR, extras).params;
}

export interface ProceduralGenerationOptions {
  // source: Measured spiral generation times, a quarter in clusters and most of the rest in glowing gas.
  readonly onShare?: (share: number) => void;
  readonly onBirthsReady?: (ctx: GalaxyStructureContext, resolved: number) => void;
  readonly obRootDonorSceneRevision?: string;
  readonly skipDustAndRemnants?: boolean;
}

export interface GalaxyPopulation {
  readonly obRootDonors?: readonly ObRootDonor[];
  foreground?: Float32Array<ArrayBuffer>;
  structureCtx: GalaxyStructureContext;
  galaxies?: { ctx: GalaxyStructureContext; place: VtPlace; carried?: CarriedField }[];
  carried?: { ctx: GalaxyStructureContext; field: CarriedField };
  resolvedStarLum1e6LsunR: number;
  mappedLineLum1e6LsunR: number;
  mappedStarLum1e6LsunR: number;
  absorbedBol1e6Lsun: number;
  emittedIr1e6Lsun: number;
  dustColumnBudget: number;
  hRDust: number;
  hZDust: number;
  ringREff: number;
}

export interface GalaxyEmitOverrides {
  readonly exactBudgetMode?: boolean;
  readonly dustBudget?: number;
  readonly foregroundLum1e6LsunR?: number;
  readonly starburstGain?: number;
  readonly carried?: number;
}

export function makeGalaxyPopulation(
  params: ProceduralGalaxyParams,
  options?: ProceduralGenerationOptions,
): GalaxyPopulation {
  return atOnce(galaxyPopulationSteps(params, options, false));
}

export const galaxyPopulationSteps = (params: ProceduralGalaxyParams, options?: ProceduralGenerationOptions, sliced = true) =>
  dearSteps('stars of a galaxy', JSON.stringify([params, options]), populationSteps(params, options, sliced));
function* populationSteps(params: ProceduralGalaxyParams, options?: ProceduralGenerationOptions,
  sliced = true): Generator<void, GalaxyPopulation> {
  const scene = buildGalaxyScene(params);
  if (scene.galaxies.length === 1 && scene.galaxies[0]!.map === null) {
    return yield* individualPopulation(params, options, {}, sliced);
  }
  const parts: GalaxyPopulation[] = [];
  for (const { spec, map } of scene.galaxies) {
    const settings = emissionSettings(params, scene, spec.params);
    const part = yield* individualPopulation(spec.params, options, settings, sliced);
    parts.push(placePopulation(part, spec.params, map, settings));
  }
  return assembleScene(params, scene, parts, options);
}

function* individualPopulation(params: ProceduralGalaxyParams, options: ProceduralGenerationOptions | undefined,
  settings: GalaxyEmitOverrides, sliced: boolean): Generator<void, GalaxyPopulation> {
  const steps = galaxySteps(params, options, settings, undefined, sliced);
  let next = steps.next();
  while (!next.done) {
    yield;
    next = steps.next(null);
  }
  return next.value;
}
