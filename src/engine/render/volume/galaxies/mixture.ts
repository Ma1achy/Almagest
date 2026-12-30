import { clamp } from '../../../../core/math/vec';
import { SCENE_RD } from '../../../../core/physics/dynamics/units';
import { isAccepted, scatteredLight } from '../../../../makers/cosmos/galaxy/generator/index';
import { stellarLight as acceptedStellarLight } from '../../../../makers/cosmos/galaxy/generator/catalogue';
import { stellarLight as measuredStellarLight } from '../../../../makers/cosmos/galaxy/scene/stellar/populations';
import { discMetals, thickMetals } from '../../../../makers/cosmos/galaxy/physics/galaxy-model';
import { barShare } from '../../../../makers/cosmos/galaxy/physics/stellar/bar';
import { DIG_FRACTION } from '../../../../makers/cosmos/galaxy/physics/dust/gas/grid/maps';
import type { GalaxyStructureContext } from '../../../../makers/cosmos/galaxy/subsystems/galaxy-field';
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

const LEAST_Z = -1.2, MOST_Z = 0.25;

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
  const p = ctx.params, accepted = isAccepted(p);
  const budget = accepted ? acceptedStellarLight(p, ctx) : measuredStellarLight(p, ctx);
  const all = Math.max(p.intrinsicLum1e6LsunR, 1e-6), mass = Math.max(budget.stellarMass, 1e6);
  const diffuse = Math.max(0, 1 - budget.bulgeLight - budget.ob - budget.hii - budget.gc);
  const inHalo = ctx.wEllip + (1 - ctx.wEllip) * clamp(p.halo, 0, 0.35);
  const inBar = barShare(p.bar, budget.bulgeFraction, p.barFraction);
  const halo = diffuse * inHalo, bar = diffuse * (1 - inHalo) * inBar, disc = Math.max(0, diffuse - halo - bar);
  const thickShare = accepted ? 0.2 : 0.065 + 0.21 / (1 + (mass / 1e10) ** 0.68);
  const thick = disc * thickShare, thin = Math.max(0, disc - thick);
  const zInner = discMetals(mass, 0.6), zOuter = discMetals(mass, 2.5), zThick = clamp(thickMetals(mass) - 0.35, LEAST_Z, -0.35);
  const metal = (z: number) => clamp(z, LEAST_Z, MOST_Z);
  const star = (population: number, share: number, logAge: number, logZ: number): StarShare => ({ population, light: all * share, logAge, logZ });

  const stars: StarShare[] = [];
  if (accepted) {
    // source: good-march stellar-spectra.wgsl, three quarters of the thin and the young disc outside, one quarter inside.
    const field = clamp(budget.field / Math.max(thin, 1e-4), 0.05, 0.25), young = Math.max(0, budget.ob + budget.dispersed);
    stars.push(
      star(0, budget.bulgeLight, 10.02, metal(zInner + 0.14)), star(1, halo, 10.06, LEAST_Z), star(2, bar, 9.92, metal(zInner + 0.10)),
      star(3, thin * 0.75 * (1 - field), 9.60, zOuter), star(3, thin * 0.75 * field, clamp(budget.fieldAge, 8.6, 9.1), zOuter),
      star(4, thick, 9.86, zThick), star(5, young * 0.75, 6.85, zOuter), star(6, thin * 0.25, 9.74, metal(zInner + 0.06)), star(7, young * 0.25, 7.25, zInner),
    );
  } else {
    const middle = Math.min(thin * 0.45, budget.field);
    stars.push(
      star(0, budget.bulgeLight, 10.0, metal(zInner + 0.05)), star(1, halo, 10.06, LEAST_Z), star(2, bar, 9.90, metal(zInner + 0.08)),
      star(3, Math.max(0, thin - middle), 9.72, zOuter), star(4, thick, 9.94, zThick), star(6, middle, 8.62, zInner),
      star(5, Math.max(0, budget.ob * 0.52 + budget.dispersed), 7.55, zOuter), star(7, Math.max(0, budget.ob * 0.48 + budget.hii * 0.35), 6.65, zInner),
    );
  }
  return {
    kpcPerUnit: ctx.units.kpcPerUnit,
    stars,
    hii: all * budget.hii * (accepted ? 0.06 : 0.12),
    dig: all * budget.hii * DIG_FRACTION,
    scattered: scatteredLight(p),
    groups: lightGroups(p.bulgeSize, p.barLen, ctx.barAngleRad),
    columns: p.gasFraction !== 0 && (p.dust ?? 1) > 0 ? dustColumns(ctx) : [],
  };
}
