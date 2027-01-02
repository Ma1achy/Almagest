import { galaxyInput } from '../../../src/makers/cosmos/galaxy/physics/galaxy-model';
import { galaxyScale } from '../../../src/makers/cosmos/galaxy/scene/units';
import type { SampledStellarPlace, StellarComponentModel } from '../../../src/makers/cosmos/galaxy/scene/stellar/places';
import { buildGalaxyStructureContext } from '../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import type { ProceduralGalaxyParams } from '../../../src/makers/cosmos/galaxy/types';

export function engineSfr(p: ProceduralGalaxyParams): number {
  const phases = galaxyInput(p).phases;
  return phases ? phases.mH2 / phases.depletion : 0;
}

export function engineGas(p: ProceduralGalaxyParams) {
  const ctx = buildGalaxyStructureContext(p);
  const t = ctx.gas?.tables;
  const kpc = galaxyScale(p);
  return {
    kpcPerUnit: kpc,
    pitchDeg: Math.atan(ctx.tanPitch) * 180 / Math.PI,
    dustMassMsun: t?.dustMass ?? 0,
    mH2: t?.mH2 ?? 0,
    mHI: t?.profiles.masses.mHI ?? 0,
    /** Wang et al. 2016 HI diameter radius (1 Msun/pc^2), kpc. */
    hiRadiusKpc: t ? t.profiles.rHI : 0,
    r25Kpc: t ? t.profiles.r25 : 0,
    /** Bar-resonance rings, kpc, when the engine has them. */
    ringsKpc: ctx.rings ? { inner: ctx.rings.inner * kpc, outer: ctx.rings.outer * kpc } : null,
    warpStartKpc: (ctx.warpStart ?? 1.25) * kpc,
  };
}

export function emittedObservables(model: StellarComponentModel, sample: (component: string) => readonly SampledStellarPlace[]) {
  const { plan, ctx } = model;
  const kpc = ctx.units.kpcPerUnit;
  const disc: [number, number][] = [];
  const bulge: [number, number][] = [];
  let zSum = 0, zLum = 0;
  let bxx = 0, bxy = 0, byy = 0;
  for (const { kind, weight } of model.weights) {
    if (kind !== 'disc' && kind !== 'ring' && kind !== 'bar' && kind !== 'bulge') continue;
    const points = sample(kind);
    const light = weight / points.length;
    for (const point of points) {
      const x = point.x * kpc, y = point.y * kpc, z = point.z * kpc;
      if (kind === 'bulge') bulge.push([Math.hypot(x, z), light]);
      else disc.push([Math.hypot(x, y), light]);
      if (kind === 'disc') {
        zSum += Math.abs(z) * light;
        zLum += light;
      }
      if (kind === 'bar') {
        bxx += x * x * light;
        bxy += x * y * light;
        byy += y * y * light;
      }
    }
  }
  const quantile = (rows: [number, number][], q: number) => {
    rows.sort((a, b) => a[0] - b[0]);
    const sum = rows.reduce((s, r) => s + r[1], 0);
    let acc = 0;
    for (const [r, l] of rows) if ((acc += l) >= q * sum) return r;
    return rows.at(-1)?.[0] ?? 0;
  };
  const r50 = quantile(disc, .5);
  return {
    totalLum1e6: ctx.params.intrinsicLum1e6LsunR,
    bulgeLightFraction: plan.wBulge * plan.light.diffuse,
    haloLightFraction: plan.wHalo * plan.light.diffuse,
    discScaleLengthKpc: r50 / 1.678,
    discR25R75: [quantile(disc, .25), quantile(disc, .75)] as const,
    bulgeHalfLightKpc: quantile(bulge, .5),
    discMeanAbsZKpc: zLum ? zSum / zLum : 0,
    barAxisDeg: bxx + byy > 0 ? 0.5 * Math.atan2(2 * bxy, bxx - byy) * 180 / Math.PI : null,
    stellarMassMsun: plan.light.stellarMass,
  };
}
