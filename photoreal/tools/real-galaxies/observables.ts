// Engine observables of a real-galaxy preset, measured in node from the
// parameters and from the emitted splats (no GPU). Shared by the unit test
// (tests/unit/real-galaxies.test.ts) and the solver (solve.ts).
import { galaxyInput, stellarBudget } from '../../src/photometric/physics/galaxy-model';
import { params as physics } from '../../src/photometric/physics/data/params';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { galaxyScale } from '../../src/photometric/scene/units';
import { buildGalaxyStructureContext } from '../../src/photometric/subsystems/galaxy-field';
import {
  RADIATIVE_SPLAT_3D_FLOATS, SplatComponent, Word, metaComponent, metaFlags, SplatFlags,
  type ProceduralGalaxyParams,
} from '../../src/photometric/types';

const softplus = (x: number) => x > 20 ? x : Math.log1p(Math.exp(x));

/** Star-formation rate the engine assigns: molecular mass over depletion time. */
export function engineSfr(p: ProceduralGalaxyParams): number {
  const phases = galaxyInput(p).phases;
  return phases ? phases.mH2 / (physics.depletion as number) : 0;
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

/** Light-weighted structure of the emitted stellar splats, in kpc. */
export function emittedObservables(p: ProceduralGalaxyParams) {
  const kpc = galaxyScale(p);
  const { splats, count } = generateProceduralSplats(p);
  const words = new Uint32Array(splats.buffer, splats.byteOffset, splats.length);
  const lum = new Map<number, number>();
  const disc: [number, number][] = [];
  const bulge: [number, number][] = [];
  let zSum = 0, zLum = 0;
  let bxx = 0, bxy = 0, byy = 0;
  let total = 0;
  for (let i = 0; i < count; i++) {
    const o = i * RADIATIVE_SPLAT_3D_FLOATS;
    const meta = words[o + Word.meta]!;
    const flags = metaFlags(meta);
    if (flags & (SplatFlags.IS_DUST_EMISSION | SplatFlags.IS_DUST_EXTINCTION | SplatFlags.IS_FOREGROUND_STAR)) continue;
    const comp = metaComponent(meta);
    const l = softplus(splats[o + Word.log_amp]!);
    if (!(l > 0)) continue;
    const x = splats[o]! * kpc, y = splats[o + 1]! * kpc, z = splats[o + 2]! * kpc;
    total += l;
    lum.set(comp, (lum.get(comp) ?? 0) + l);
    const r = Math.hypot(x, y);
    if (comp === SplatComponent.DISC || comp === SplatComponent.RING || comp === SplatComponent.BAR) disc.push([r, l]);
    if (comp === SplatComponent.DISC) { zSum += Math.abs(z) * l; zLum += l; }
    if (comp === SplatComponent.BULGE) bulge.push([Math.hypot(x, z), l]);
    if (comp === SplatComponent.BAR) { bxx += x * x * l; bxy += x * y * l; byy += y * y * l; }
  }
  const quantile = (rows: [number, number][], q: number) => {
    rows.sort((a, b) => a[0] - b[0]);
    const sum = rows.reduce((s, r) => s + r[1], 0);
    let acc = 0;
    for (const [r, l] of rows) if ((acc += l) >= q * sum) return r;
    return rows.at(-1)?.[0] ?? 0;
  };
  // Exponential disc: half the light inside 1.678 R_d. Use the 25-75 %
  // light radii, whose ratio is set by the profile shape, as a check.
  const r50 = quantile(disc, .5);
  return {
    totalLum1e6: total,
    bulgeLightFraction: (lum.get(SplatComponent.BULGE) ?? 0) / total,
    haloLightFraction: (lum.get(SplatComponent.HALO) ?? 0) / total,
    discScaleLengthKpc: r50 / 1.678,
    discR25R75: [quantile(disc, .25), quantile(disc, .75)] as const,
    /** Edge-on (x, z) half-light radius of the bulge splat centres, kpc. */
    bulgeHalfLightKpc: quantile(bulge, .5),
    discMeanAbsZKpc: zLum ? zSum / zLum : 0,
    /** Light-weighted major-axis angle of the bar splats, deg from +x. */
    barAxisDeg: bxx + byy > 0 ? 0.5 * Math.atan2(2 * bxy, bxx - byy) * 180 / Math.PI : null,
    stellarMassMsun: stellarBudget(p).stellarMass,
  };
}
