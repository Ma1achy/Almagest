import { SCENE_RD } from '../../../../core/physics/dynamics/units';
import { scatteredLight } from '../../../../makers/cosmos/galaxy/generator/index';
import type { GalaxyStructureContext } from '../../../../makers/cosmos/galaxy/subsystems/galaxy-field';
import { populationLight } from '../../../../makers/cosmos/galaxy/subsystems/stars/diffuse/mixture';
import { dustColumns, type DustColumn } from './escape';
import { GALAXY_LIGHT_GROUPS } from './layout';

export interface StarShare {
  readonly population: number;
  readonly light: number;
  readonly logAge: number;
  readonly logZ: number;
}

export interface LightGroup {
  readonly centre: readonly [number, number, number];
  readonly softRadius: number;
  readonly core: number;
  readonly disc: number;
}

export interface GalaxyMixture {
  readonly kpcPerUnit: number;
  readonly stars: readonly StarShare[];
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

export function galaxyMixture(ctx: GalaxyStructureContext): GalaxyMixture {
  const p = ctx.params, { stars, ionised1e6LsunR } = populationLight(ctx);
  return {
    kpcPerUnit: ctx.units.kpcPerUnit,
    stars: stars.map(({ population, lum1e6LsunR: light, logAge, logZ }) => ({ population, light, logAge, logZ })),
    hii: 0,
    dig: ionised1e6LsunR,
    scattered: scatteredLight(p),
    groups: lightGroups(p.bulgeSize, p.barLen, ctx.barAngleRad),
    columns: p.gasFraction !== 0 && (p.dust ?? 1) > 0 ? dustColumns(ctx) : [],
  };
}
