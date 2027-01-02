import { atOnce } from '../../../../core/workers/steps';
import { SCENE_RD } from '../../../../core/physics/dynamics/units';
import { scatteredLight } from '../../../../makers/cosmos/galaxy/generator/index';
import type { GalaxyStructureContext } from '../../../../makers/cosmos/galaxy/subsystems/galaxy-field';
import { populationLightSteps } from '../../../../makers/cosmos/galaxy/subsystems/stars/diffuse/mixture';
import { dustColumns, type DustColumn } from './escape';
import { GALAXY_LIGHT_GROUPS } from './layout';

export const STAR_SHARE_FLOATS = 4;

export interface LightGroup {
  readonly centre: readonly [number, number, number];
  readonly softRadius: number;
  readonly core: number;
  readonly disc: number;
}

export interface GalaxyMixture {
  readonly kpcPerUnit: number;
  readonly stars: readonly number[];
  readonly embedded: number;
  readonly hii: number;
  readonly dig: number;
  readonly scattered: number;
  readonly groups: readonly LightGroup[];
  readonly columns: readonly DustColumn[];
}

// source: good-march 8-group light reduction, a core and seven sectors of the disc.
function lightGroups(bulgeRe: number, barLen: number, barAngleRad: number): LightGroup[] {
  const coreShare = 0.22, inner = 3, outer = GALAXY_LIGHT_GROUPS - 1 - inner;
  const rInner = Math.max(0.35, 0.65 * SCENE_RD), rOuter = Math.max(0.85, 1.55 * SCENE_RD);
  const ring = (count: number, radius: number, turn: number, soft: number, share: number): LightGroup[] =>
    Array.from({ length: count }, (_, i) => {
      const angle = barAngleRad + 2 * Math.PI * (i + turn) / count;
      return { centre: [radius * Math.cos(angle), radius * Math.sin(angle), 0], softRadius: soft * radius, core: 0, disc: share * (1 - coreShare) / count };
    });
  return [
    { centre: [0, 0, 0], softRadius: Math.max(0.08, 0.7 * bulgeRe + 0.12 * barLen), core: 1, disc: coreShare },
    ...ring(inner, rInner, 0, 0.42, 0.56), ...ring(outer, rOuter, 0.5, 0.48, 0.44),
  ];
}

export const galaxyMixture = (ctx: GalaxyStructureContext): GalaxyMixture => atOnce(galaxyMixtureSteps(ctx));
export function* galaxyMixtureSteps(ctx: GalaxyStructureContext): Generator<void, GalaxyMixture> {
  const p = ctx.params, { stars: all, ionised1e6LsunR } = yield* populationLightSteps(ctx), stars = all.filter(({ embedded }) => !embedded);
  yield;
  return {
    kpcPerUnit: ctx.units.kpcPerUnit,
    stars: stars.flatMap(({ population, lum1e6LsunR, logAge, logZ }) => [population, lum1e6LsunR, logAge, logZ]),
    embedded: all.reduce((sum, { embedded, lum1e6LsunR }) => sum + (embedded ? lum1e6LsunR : 0), 0),
    hii: 0,
    dig: ionised1e6LsunR,
    scattered: scatteredLight(p),
    groups: lightGroups(p.bulgeSize, p.barLen, ctx.barAngleRad),
    columns: p.gasFraction !== 0 && (p.dust ?? 1) > 0 ? dustColumns(ctx) : [],
  };
}
